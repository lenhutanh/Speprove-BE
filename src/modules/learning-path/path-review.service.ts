import { singleton } from 'tsyringe'
import { AssessmentService } from '~/modules/assessment/public'
import { ContentUnitService, PartKind, PracticeLinkDto } from '~/modules/content/public'
import { LatestAnswerDto, LearnerResultService } from '~/modules/practice/public'
import { REVIEW_ON_PAGE } from './learning-path.constants'
import type { ReviewItemDto } from './learning-path.dto'
import type { PathState } from './learning-path.type'
import { listLongestAgo, listToReview, lowestCriterionOf } from './rules/review.util'

export type ReviewItem = { answer: LatestAnswerDto; link: PracticeLinkDto }

/** "Nên ôn": the questions of the stage that are worth repeating now. It is a view on the answers, nothing is stored. */
@singleton()
export class PathReviewService {
  constructor(
    private readonly contentUnitService: ContentUnitService,
    private readonly assessmentService: AssessmentService,
    private readonly learnerResultService: LearnerResultService
  ) {}

  /** Questions a learner can no longer open are left out. `candidates` limits how many are looked up. */
  public async list(
    userId: string,
    { level, step }: PathState,
    latest: LatestAnswerDto[],
    today: string,
    candidates?: number
  ): Promise<ReviewItem[]> {
    if (!level || !step) return []
    const since = step.startedAt
    const spoken = await this.learnerResultService.listScored(userId, { since, withWords: true })
    const due = listToReview({ latest, spoken, band: level.overall, since }, today)
    return await this.withLinks(due.slice(0, candidates))
  }

  /** What a review session suggests: the list, or the questions not spoken for longest when nothing is due. */
  public async suggest(
    userId: string,
    path: PathState,
    latest: LatestAnswerDto[],
    today: string
  ): Promise<ReviewItem[]> {
    const toReview = await this.list(userId, path, latest, today, REVIEW_ON_PAGE.candidates)
    if (toReview.length > 0 || !path.step) return toReview
    const longestAgo = listLongestAgo(latest, path.step.startedAt, today)
    return await this.withLinks(longestAgo.slice(0, REVIEW_ON_PAGE.candidates))
  }

  private async withLinks(answers: LatestAnswerDto[]): Promise<ReviewItem[]> {
    const links = await this.contentUnitService.findPracticeLinks(answers.map((answer) => answer.questionId))
    return answers.flatMap((answer) => {
      const link = links.get(answer.questionId)
      return link ? [{ answer, link }] : []
    })
  }

  public async describe(items: ReviewItem[]): Promise<ReviewItemDto[]> {
    const limitations = await this.assessmentService.findLimitations(items.map(({ answer }) => answer.id))
    return items.map(({ answer, link }) => {
      const criterion = lowestCriterionOf(answer)
      return {
        question: { id: answer.questionId, unitId: answer.unitId, content: answer.content, ...link },
        part: answer.part as PartKind,
        band: answer.summary.overall!,
        attemptId: answer.id,
        improve: criterion && { criterion, text: limitations.get(answer.id)?.[criterion] ?? null },
        spokenAt: answer.submittedAt
      }
    })
  }
}
