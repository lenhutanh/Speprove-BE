import { singleton } from 'tsyringe'
import { AssessmentService } from '~/modules/assessment/public'
import { ContentUnitService, PartKind, PracticeLinkDto } from '~/modules/content/public'
import type { LatestAnswerDto } from '~/modules/practice/public'
import { REVIEW_ON_PAGE } from './learning-path.constants'
import type { ReviewItemDto } from './learning-path.dto'
import type { PathState } from './learning-path.type'
import { listLongestAgo, listToReview, lowestCriterionOf } from './rules/review.util'

export type ReviewItem = { answer: LatestAnswerDto; link: PracticeLinkDto }

/** "Nên ôn": the learned questions that are worth repeating. It is a view on the newest scores, nothing is stored. */
@singleton()
export class PathReviewService {
  constructor(
    private readonly contentUnitService: ContentUnitService,
    private readonly assessmentService: AssessmentService
  ) {}

  /** Questions a learner can no longer open are left out. `candidates` limits how many are looked up. */
  public async list(
    path: PathState,
    latest: LatestAnswerDto[],
    today: string,
    candidates?: number
  ): Promise<ReviewItem[]> {
    if (!path.level) return []
    return await this.withLinks(listToReview(latest, path.level.overall, today).slice(0, candidates))
  }

  /** What a review session suggests: the list, or learned questions of long ago when nothing is below the band. */
  public async suggest(path: PathState, latest: LatestAnswerDto[], today: string): Promise<ReviewItem[]> {
    const toReview = await this.list(path, latest, today, REVIEW_ON_PAGE.candidates)
    if (toReview.length > 0) return toReview
    return await this.withLinks(listLongestAgo(latest, today).slice(0, REVIEW_ON_PAGE.candidates))
  }

  public async withLinks(answers: LatestAnswerDto[]): Promise<ReviewItem[]> {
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
