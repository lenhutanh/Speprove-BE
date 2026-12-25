import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Page, pageMeta } from '~/core/persistence/list'
import { AccountService } from '~/modules/account/public'
import { PricingService } from '~/modules/billing/public'
import { LearnerResultService } from '~/modules/practice/public'
import {
  HOURS_PER_HALF_BAND,
  LEARNING_PATH_MESSAGES,
  LEARNING_PATH_TOKENS,
  PACE,
  REVIEW_ON_PAGE,
  SESSION_KIND,
  STUDY_DAYS
} from './learning-path.constants'
import type { LearningPathDto, PaceOptionDto, ReviewItemDto, StageReportDto } from './learning-path.dto'
import { LearningPathMapper } from './learning-path.mapper'
import type { ILearningStageRepository } from './learning-stage.repository.interface'
import type { PaceOptionsQueryType, ReviewQueryType, SaveGoalBodyType, Schedule } from './learning-path.type'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { PathReviewService } from './path-review.service'
import { PathSyncService, SyncedPath, SyncRequest } from './path-sync.service'
import { listMilestones, minutesPerSession, weeksToGainHalfBand } from './rules/milestone.util'
import { nextSession } from './rules/progress.util'
import { repeatOfToday } from './rules/review.util'
import { toPathPrices } from './rules/task.util'
import { creditsPerWeek } from './rules/theme.util'

const STUDY_DAY_COUNTS = Array.from(
  { length: STUDY_DAYS.MAX - STUDY_DAYS.MIN + 1 },
  (_, index) => STUDY_DAYS.MIN + index
)

@singleton()
export class LearningPathService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningWeekRepository) private readonly weekRepository: ILearningWeekRepository,
    @inject(LEARNING_PATH_TOKENS.ILearningStageRepository) private readonly stageRepository: ILearningStageRepository,
    private readonly pathSyncService: PathSyncService,
    private readonly pathReviewService: PathReviewService,
    private readonly learningPathMapper: LearningPathMapper,
    private readonly accountService: AccountService,
    private readonly pricingService: PricingService,
    private readonly learnerResultService: LearnerResultService
  ) {}

  public async getMine(userId: string): Promise<LearningPathDto> {
    return await this.syncAndMap(userId)
  }

  public async saveGoal(userId: string, goal: SaveGoalBodyType): Promise<LearningPathDto> {
    return await this.syncAndMap(userId, { goal })
  }

  /** Closes a review, after any number of repeats, or skips the Mini test (AC49, AC53). */
  public async finishSession(userId: string, sessionId: string): Promise<LearningPathDto> {
    const synced = await this.pathSyncService.sync(userId)
    const session = nextSession(synced?.week ?? null)
    if (session?.id !== sessionId) {
      throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.SESSION_NOT_OPEN)
    }
    if (session.kind !== SESSION_KIND.REVIEW && session.kind !== SESSION_KIND.MINI_TEST) {
      throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.SESSION_NEEDS_ANSWERS)
    }
    return await this.syncAndMap(userId, { finishedSessionId: sessionId })
  }

  public async getReview(userId: string, { page, limit }: ReviewQueryType): Promise<Page<ReviewItemDto>> {
    const synced = await this.pathSyncService.sync(userId)
    const items = synced ? await this.pathReviewService.list(synced.path, synced.latest, synced.today) : []
    const shown = items.slice((page - 1) * limit, page * limit)
    return { data: await this.pathReviewService.describe(shown), meta: pageMeta(page, limit, items.length) }
  }

  /** The report of the stage that this test closed. It can be asked right after the test, so the path is read first. */
  public async getReport(userId: string, testId: string): Promise<StageReportDto> {
    await this.pathSyncService.sync(userId)
    const stage = await this.stageRepository.findOne({ userId, testId })
    if (!stage?.report) throw new AppError(ERROR_CODES.NOT_FOUND, LEARNING_PATH_MESSAGES.NO_REPORT)
    return { stage: stage.number, themes: stage.themes, ...stage.report }
  }

  public async getPaceOptions({ from, target }: PaceOptionsQueryType): Promise<PaceOptionDto[]> {
    const prices = toPathPrices(await this.pricingService.getList())
    const startBand = from ?? HOURS_PER_HALF_BAND[0].upTo

    return Object.values(PACE).map((pace) => ({
      pace,
      minutes: minutesPerSession(pace),
      byDays: Object.fromEntries(
        STUDY_DAY_COUNTS.map((days) => {
          const schedule: Schedule = { pace, studyDays: Array.from({ length: days }, (_, index) => index + 1) }
          const plan = target === undefined ? null : listMilestones(startBand, target, schedule)
          return [
            String(days),
            {
              credits: creditsPerWeek(schedule, startBand, prices),
              weeks: weeksToGainHalfBand(startBand, schedule),
              totalWeeks: plan && plan.reduce((sum, milestone) => sum + milestone.weeks, 0)
            }
          ]
        })
      )
    }))
  }

  private async syncAndMap(userId: string, request?: SyncRequest): Promise<LearningPathDto> {
    const [synced, rules] = await Promise.all([
      this.pathSyncService.sync(userId, request),
      this.pricingService.getList()
    ])
    if (!synced) {
      const { balance } = await this.accountService.getGoal(userId)
      return this.learningPathMapper.toSurveyResponse(balance)
    }
    const [doneInStep, beingScored, lastTestId, suggestions] = await Promise.all([
      this.weekRepository.findDoneSessions(userId, synced.path.step?.sessionsDone ?? 0),
      this.learnerResultService.listQuestionsBeingScored(userId),
      this.findLastReport(userId, synced),
      this.getSuggestions(synced)
    ])
    return this.learningPathMapper.toResponse(
      synced,
      { doneInStep, beingScored, lastTestId, ...suggestions },
      toPathPrices(rules)
    )
  }

  private async findLastReport(userId: string, { path: { step } }: SyncedPath): Promise<string | null> {
    if (!step || step.number === 1) return null
    const last = await this.stageRepository.findOne({ userId, number: step.number - 1 })
    return last?.report ? last.testId : null
  }

  private async getSuggestions({ path, week, latest, today }: SyncedPath) {
    const again = repeatOfToday(week, latest, path.step?.focus ?? null, today)
    const [toReview, toRepeat] = await Promise.all([
      this.pathReviewService.list(path, latest, today, REVIEW_ON_PAGE.candidates),
      this.pathReviewService.withLinks(again ? [again] : [])
    ])
    const shown = toReview.slice(0, REVIEW_ON_PAGE.shown)
    const items = await this.pathReviewService.describe([...shown, ...toRepeat])
    return { review: items.slice(0, shown.length), repeat: items[shown.length] ?? null }
  }
}
