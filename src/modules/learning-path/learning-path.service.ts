import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { AccountService } from '~/modules/account/public'
import { PricingService } from '~/modules/billing/public'
import { LearnerResultService, LevelTestService } from '~/modules/practice/public'
import {
  HOURS_PER_HALF_BAND,
  LEARNING_PATH_MESSAGES,
  LEARNING_PATH_TOKENS,
  PACE,
  STUDY_DAYS,
  TASK_TYPE
} from './learning-path.constants'
import type { LearningPathDto, PaceOptionDto, StartedTestDto } from './learning-path.dto'
import { LearningPathMapper } from './learning-path.mapper'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import type { PaceOptionsQueryType, SaveGoalBodyType, Schedule } from './learning-path.type'
import type { ILearningWeekRepository } from './learning-week.repository.interface'
import { PathSyncService, SyncedPath, SyncRequest } from './path-sync.service'
import { testToOffer } from './rules/level-test.util'
import { listMilestones, minutesPerSession, weeksToGainHalfBand } from './rules/milestone.util'
import { findTask } from './rules/progress.util'
import { creditsPerWeek, newId, toPathPrices } from './rules/recipe.util'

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

  public async completeTask(userId: string, taskId: string): Promise<LearningPathDto> {
    const synced = await this.pathSyncService.sync(userId)
    const task = findTask(synced?.week ?? null, taskId)
    if (!task) throw new AppError(ERROR_CODES.NOT_FOUND, LEARNING_PATH_MESSAGES.TASK_NOT_FOUND)
    if (task.type !== TASK_TYPE.VOCAB) {
      throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.TASK_NOT_VOCABULARY)
    }
    return await this.syncAndMap(userId, { learnedTaskId: taskId })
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
              credits: creditsPerWeek(days, pace, prices),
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
    const [doneInStep, beingScored] = await Promise.all([
      this.weekRepository.findDoneSessions(userId, synced.path.step.sessionsDone),
      this.learnerResultService.listQuestionsBeingScored(userId)
    ])
    return this.learningPathMapper.toResponse(synced, { doneInStep, beingScored }, toPathPrices(rules))
  }
}
