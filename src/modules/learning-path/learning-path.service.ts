import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Page, pageMeta } from '~/core/persistence/list'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { AccountService } from '~/modules/account/public'
import { PricingService } from '~/modules/billing/public'
import { LearnerResultService, LevelTestService } from '~/modules/practice/public'
import {
  HOURS_PER_HALF_BAND,
  LEARNING_PATH_MESSAGES,
  LEARNING_PATH_TOKENS,
  PACE,
  REVIEW_ON_PAGE,
  SESSION_KIND,
  STUDY_DAYS
} from './learning-path.constants'
import type { LearningPathDto, PaceOptionDto, ReviewItemDto, StartedTestDto } from './learning-path.dto'
import { LearningPathMapper } from './learning-path.mapper'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import type { PaceOptionsQueryType, ReviewQueryType, SaveGoalBodyType, Schedule } from './learning-path.type'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { PathReviewService } from './path-review.service'
import { PathSyncService, SyncedPath, SyncRequest } from './path-sync.service'
import { testToOffer } from './rules/level-test.util'
import { listMilestones, minutesPerSession, weeksToGainHalfBand } from './rules/milestone.util'
import { nextSession } from './rules/progress.util'
import { repeatOfToday } from './rules/review.util'
import { newId, toPathPrices } from './rules/task.util'
import { creditsPerWeek } from './rules/theme.util'

const STUDY_DAY_COUNTS = Array.from(
  { length: STUDY_DAYS.MAX - STUDY_DAYS.MIN + 1 },
  (_, index) => STUDY_DAYS.MIN + index
)

@singleton()
export class LearningPathService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningPathRepository) private readonly pathRepository: ILearningPathRepository,
    @inject(LEARNING_PATH_TOKENS.ILearningWeekRepository) private readonly weekRepository: ILearningWeekRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly pathSyncService: PathSyncService,
    private readonly pathReviewService: PathReviewService,
    private readonly learningPathMapper: LearningPathMapper,
    private readonly accountService: AccountService,
    private readonly pricingService: PricingService,
    private readonly learnerResultService: LearnerResultService,
    private readonly levelTestService: LevelTestService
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

  public async startTest(userId: string): Promise<StartedTestDto> {
    const synced = await this.pathSyncService.sync(userId)
    if (!synced) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.SURVEY_FIRST)
    if (synced.path.activeTestId) return { mockTestId: synced.path.activeTestId }

    const mockTestId = await this.openTest(userId, synced)
    if (mockTestId) return { mockTestId }

    const activeTestId = (await this.pathSyncService.sync(userId))?.path.activeTestId
    if (!activeTestId) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.CHANGED_MEANWHILE)
    return { mockTestId: activeTestId }
  }

  /** Returns null when another request changed the path first: nothing is created then. */
  private async openTest(userId: string, synced: SyncedPath): Promise<string | null> {
    const { id, revision } = synced
    const kind = testToOffer(synced)
    if (!kind) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.NO_TEST_OPEN)

    const practicedUnits = await this.learnerResultService.getPracticedUnits(userId)
    const draft = await this.levelTestService.draft(userId, kind, [...practicedUnits.keys()])
    return await this.transactionRunner.run(async () => {
      const activeTestId = newId()
      if (!(await this.pathRepository.saveIfCurrent(id, revision, { activeTestId }))) return null
      await this.levelTestService.create({ ...draft, _id: activeTestId })
      return activeTestId
    })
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
    const [doneInStep, beingScored, suggestions] = await Promise.all([
      this.weekRepository.findDoneSessions(userId, synced.path.step?.sessionsDone ?? 0),
      this.learnerResultService.listQuestionsBeingScored(userId),
      this.getSuggestions(synced)
    ])
    return this.learningPathMapper.toResponse(synced, { doneInStep, beingScored, ...suggestions }, toPathPrices(rules))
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
