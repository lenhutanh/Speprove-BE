import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, PricingService, WalletService } from '~/modules/billing/public'
import { ContentUnitService, QuestionService } from '~/modules/content/public'
import {
  LEVEL_TEST_TYPE,
  LevelTestRequest,
  LevelTestService,
  MOCK_TEST_PRICING_KEY,
  MOCK_TEST_TYPE
} from '~/modules/practice/public'
import { LEARNING_PATH_MESSAGES, LEARNING_PATH_TOKENS, SESSION_KIND } from './learning-path.constants'
import type { StartedTestDto } from './learning-path.dto'
import type { ILearningPathRepository } from './learning-path.repository.interface'
import type { PathState, StartTestBodyType } from './learning-path.type'
import type { ILearningStageRepository } from './learning-stage.repository.interface'
import { PathSyncService, SyncedPath } from './path-sync.service'
import { startOfDay } from './rules/day.util'
import { offerPrice, testToOffer } from './rules/level-test.util'
import { pickMiniTest } from './rules/mini-test.util'
import { nextSession } from './rules/progress.util'
import { practicedQuestions } from './rules/stage.util'
import { newId, toPathPrices } from './rules/task.util'

const MAX_STAGES = 100

type NewTest = {
  request: LevelTestRequest
  /** What the path remembers about the test */
  changes: (testId: string) => Partial<PathState>
  points: number
}

/** Opens the tests of the path: placement, Mini test and milestone test. */
@singleton()
export class PathTestService {
  constructor(
    @inject(LEARNING_PATH_TOKENS.ILearningPathRepository) private readonly pathRepository: ILearningPathRepository,
    @inject(LEARNING_PATH_TOKENS.ILearningStageRepository) private readonly stageRepository: ILearningStageRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly pathSyncService: PathSyncService,
    private readonly levelTestService: LevelTestService,
    private readonly contentUnitService: ContentUnitService,
    private readonly questionService: QuestionService,
    private readonly pricingService: PricingService,
    private readonly walletService: WalletService
  ) {}

  /** The test that is already open is resumed, at no cost. */
  public async start(userId: string, { kind, acceptedPoints }: StartTestBodyType): Promise<StartedTestDto> {
    const synced = await this.sync(userId)
    const open = this.findOpen(synced, kind)
    if (open) return { mockTestId: open }

    const test =
      kind === LEVEL_TEST_TYPE.MINI ? await this.miniTest(synced) : await this.levelTest(userId, synced, kind)
    if (test.points !== acceptedPoints) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.PRICE_CHANGED)

    const mockTestId = (await this.create(userId, synced, test)) ?? this.findOpen(await this.sync(userId), kind)
    if (!mockTestId) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.CHANGED_MEANWHILE)
    return { mockTestId }
  }

  private async sync(userId: string): Promise<SyncedPath> {
    const synced = await this.pathSyncService.sync(userId)
    if (!synced) throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.SURVEY_FIRST)
    return synced
  }

  private findOpen({ path, openTest, miniTest }: SyncedPath, kind: StartTestBodyType['kind']): string | null {
    // A Mini test that is completed and still here had too few words
    if (kind === LEVEL_TEST_TYPE.MINI) return miniTest && !miniTest.result ? miniTest.id : null
    return !kind || openTest?.kind === kind ? path.activeTestId : null
  }

  private async miniTest({ path, week, latest }: SyncedPath): Promise<NewTest> {
    const session = nextSession(week)
    if (session?.kind !== SESSION_KIND.MINI_TEST || !session.builtAt) {
      throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.NO_TEST_OPEN)
    }
    const step = path.step!
    const [catalog, hidden] = await Promise.all([
      this.contentUnitService.getCatalog(),
      this.questionService.findHiddenIds(latest.map((answer) => answer.questionId))
    ])
    const questionIds = pickMiniTest({
      latest: latest.filter((answer) => !hidden.includes(answer.questionId)),
      stageStartedAt: step.startedAt,
      catalog,
      random: Math.random
    })
    return {
      request: { kind: LEVEL_TEST_TYPE.MINI, questionIds },
      changes: (miniTestId) => ({ step: { ...step, miniTestId } }),
      points: 0
    }
  }

  private async levelTest(userId: string, synced: SyncedPath, kind: StartTestBodyType['kind']): Promise<NewTest> {
    const { path, latest } = synced
    const offer = path.activeTestId ? null : testToOffer(synced)
    if (!offer || (kind && kind !== offer.kind)) {
      throw new AppError(ERROR_CODES.CONFLICT, LEARNING_PATH_MESSAGES.NO_TEST_OPEN)
    }
    const practiced = practicedQuestions(latest)
    if (offer.kind !== LEVEL_TEST_TYPE.MILESTONE) {
      const request = { kind: LEVEL_TEST_TYPE.PLACEMENT, practiced }
      return { request, changes: (activeTestId) => ({ activeTestId }), points: 0 }
    }
    return {
      request: { kind: LEVEL_TEST_TYPE.MILESTONE, practiced, themeIds: await this.themesOfMilestone(userId, path) },
      changes: (activeTestId) => ({
        activeTestId,
        activeTestPaid: offer.isPaid,
        paidTryLeft: path.paidTryLeft && !offer.isPaid
      }),
      points: offerPrice(offer, path, toPathPrices(await this.pricingService.getList()))
    }
  }

  private async themesOfMilestone(userId: string, { current, step }: PathState): Promise<string[]> {
    const endedAt = { $gte: startOfDay(current!.startedAt) }
    const stages = await this.stageRepository.findMany({ userId, endedAt }, { sort: { number: -1 }, limit: MAX_STAGES })
    const currentThemes = step && step.sessionsDone > 0 ? step.themes : []
    return [...stages.flatMap((stage) => stage.themes), ...currentThemes].map((theme) => theme.id)
  }

  /** Returns null when another request changed the path first: nothing is created or charged then. */
  private async create(userId: string, synced: SyncedPath, test: NewTest): Promise<string | null> {
    const draft = await this.levelTestService.draft(userId, test.request)
    return await this.transactionRunner.run(async () => {
      const testId = newId()
      const { id, revision, path } = synced
      if (!(await this.pathRepository.saveIfCurrent(id, revision, test.changes(testId)))) return null
      await this.levelTestService.create({ ...draft, _id: testId })
      if (test.points > 0) {
        await this.walletService.charge({
          userId,
          pricing: MOCK_TEST_PRICING_KEY[MOCK_TEST_TYPE.FULL_TEST],
          refType: CREDIT_LOG_REF_TYPE.USAGE,
          refId: testId,
          ...LEDGER_NOTE.milestoneTestCharge(path.current!.band)
        })
      }
      return testId
    })
  }
}
