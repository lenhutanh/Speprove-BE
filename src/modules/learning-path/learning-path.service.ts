import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Page, pageMeta } from '~/core/persistence/list'
import { vietnamDate } from '~/core/utils/period.util'
import { AccountService } from '~/modules/account/public'
import { PricingService } from '~/modules/billing/public'
import { LearnerResultService } from '~/modules/practice/public'
import {
  HOURS_PER_HALF_BAND,
  LEARNING_PATH_MESSAGES,
  LEARNING_PATH_TOKENS,
  Pace,
  PACE,
  REVIEW_ON_PAGE,
  SESSION_KIND,
  STUDY_DAYS
} from './learning-path.constants'
import type { LearningPathDto, PaceOptionDto, ReviewItemDto, StageReportDto } from './learning-path.dto'
import { LearningPathMapper } from './learning-path.mapper'
import type { ILearningStageRepository } from './learning-stage.repository.interface'
import type {
  PaceOptionsQueryType,
  ReminderSetting,
  ReviewQueryType,
  SaveGoalBodyType,
  Schedule
} from './learning-path.type'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { PathReviewService } from './path-review.service'
import { PathSyncService, SyncedPath, SyncRequest } from './path-sync.service'
import { listMilestones, minutesPerSession, tightness, weeksToGainHalfBand } from './rules/milestone.util'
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

  /** Another question in place of one that was not answered yet (AC48). */
  public async swapTask(userId: string, taskId: string): Promise<LearningPathDto> {
    return await this.syncAndMap(userId, { swappedTaskId: taskId })
  }

  /** A learner who sets it is back, so the reminders of a break start again. */
  public async saveReminder(userId: string, setting: ReminderSetting): Promise<LearningPathDto> {
    return await this.syncAndMap(userId, { reminder: { ...setting, breakReminders: 0 } })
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

  /** What each pace gives a learner who starts today. The notice before saving uses the same rule as the path page. */
  public async getPaceOptions({ from, target, examDate }: PaceOptionsQueryType): Promise<PaceOptionDto[]> {
    const prices = toPathPrices(await this.pricingService.getList())
    const startBand = from ?? HOURS_PER_HALF_BAND[0].upTo
    const today = vietnamDate(new Date())
    const exam = examDate ? vietnamDate(examDate) : null

    const estimate = (pace: Pace, days: number) => {
      const schedule: Schedule = { pace, studyDays: Array.from({ length: days }, (_, index) => index + 1) }
      const milestones = target === undefined ? null : listMilestones(startBand, target, schedule)
      const plan = from === undefined ? null : milestones
      const tight = plan && tightness({ milestones: plan, current: { startedAt: today } }, exam, today)
      return {
        credits: creditsPerWeek(schedule, startBand, prices),
        weeks: weeksToGainHalfBand(startBand, schedule),
        totalWeeks: milestones && milestones.reduce((sum, milestone) => sum + milestone.weeks, 0),
        fits: plan && !tight,
        reachableBand: tight?.reachableBand ?? null
      }
    }

    return Object.values(PACE).map((pace) => ({
      pace,
      minutes: minutesPerSession(pace),
      byDays: Object.fromEntries(STUDY_DAY_COUNTS.map((days) => [String(days), estimate(pace, days)]))
    }))
  }

  private async syncAndMap(userId: string, request?: SyncRequest): Promise<LearningPathDto> {
    const [synced, rules] = await Promise.all([
      this.pathSyncService.sync(userId, request),
      this.pricingService.getList()
    ])
    if (!synced) {
      if (request) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.SURVEY_FIRST)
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
