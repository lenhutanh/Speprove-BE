import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import type { Entity } from '~/core/persistence/entity.util'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, WalletService } from '~/modules/billing/public'
import { PART_KIND, QuestionService } from '../../content/public'
import { ForecastService } from '../../content/forecast/forecast.service'
import { ForecastQuestionService } from '../../content/forecast-question/forecast-question.service'
import { ForecastTopicService } from '../../content/forecast-topic/forecast-topic.service'
import { VoiceService } from '../../content/voice/voice.service'
import { ATTEMPT_STATUS } from '../attempt/attempt.constants'
import { toSnapshot } from '../attempt/attempt.util'
import type { IAttemptRepository } from '../attempt/attempt.repository.interface'
import { AttemptService } from '../attempt/attempt.service'
import { PracticeProducer } from '../jobs/practice.producer'
import { Notifier } from '../notifier.service'
import { RefundService } from '../refund.service'
import {
  ANSWERABLE_MOCK_TEST_STATUSES,
  INSTRUCTION_KEYS,
  INSTRUCTION_SCRIPTS,
  isLevelTest,
  MOCK_TEST_PRICING_KEY,
  MOCK_TEST_QUESTIONS,
  MOCK_TEST_STATUS,
  MOCK_TEST_TYPE,
  OPEN_MOCK_TEST_STATUSES
} from './mock-test.constants'
import { MockTestMapper } from './mock-test.mapper'
import type { MockTestItem, MockTestType } from './mock-test.model'
import type { IMockTestRepository } from './mock-test.repository.interface'
import type { CreateMockTestBodyType, MockTestQueryType, SaveMockTestNoteBodyType } from './mock-test.type'
import { aggregateResult, isExpired } from './mock-test.util'
import { MOCK_TEST_LIST } from './mock-test.validation'
import { MOCK_TEST_TOKENS } from '~/modules/practice/mock-test/mock-test.constants'
import { ATTEMPT_TOKENS } from '~/modules/practice/attempt/attempt.constants'

const RECENT_MOCK_TESTS = 3
const PAID_TESTS_ONLY = { type: { $in: Object.values(MOCK_TEST_TYPE) } }

type Picked = { part: number; questionId: string }
type Item = Entity<MockTestType>['items'][number]
type ScriptKey = keyof typeof INSTRUCTION_SCRIPTS

@singleton()
export class MockTestService {
  constructor(
    @inject(MOCK_TEST_TOKENS.IMockTestRepository) private readonly mockTestRepository: IMockTestRepository,
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    private readonly mockTestMapper: MockTestMapper,
    private readonly forecastService: ForecastService,
    private readonly voiceService: VoiceService,
    private readonly forecastTopicService: ForecastTopicService,
    private readonly forecastQuestionService: ForecastQuestionService,
    private readonly questionService: QuestionService,
    private readonly walletService: WalletService,
    private readonly attemptService: AttemptService,
    private readonly practiceProducer: PracticeProducer,
    private readonly refundService: RefundService,
    private readonly notifier: Notifier,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async create(userId: string, data: CreateMockTestBodyType) {
    const [voice, activeForecast, recent] = await Promise.all([
      data.voiceId ? this.voiceService.resolveVoice(data.voiceId) : this.voiceService.getRandomVoice(),
      this.forecastService.getCurrentActiveForecast(),
      this.getRecentMockTests(userId, RECENT_MOCK_TESTS)
    ])

    const picked = await this.pickQuestions(data.type, activeForecast.id, recent)
    const summaries = await this.questionService.getSummaries(picked.map((item) => item.questionId))
    const items = picked.map((item, order) => ({
      order,
      part: item.part,
      questionId: item.questionId,
      question: toSnapshot(summaries[order])
    }))

    const mockTest = await this.transactionRunner.run(async () => {
      const created = await this.mockTestRepository.create({
        userId,
        forecastId: activeForecast.id,
        voiceId: voice.id,
        type: data.type,
        items: items as unknown as MockTestItem[]
      })

      await this.walletService.charge({
        userId,
        pricing: MOCK_TEST_PRICING_KEY[data.type],
        refType: CREDIT_LOG_REF_TYPE.USAGE,
        refId: created.id,
        ...LEDGER_NOTE.mockCharge(data.type)
      })

      return created
    })

    return this.mockTestMapper.toResponse(mockTest, { withItems: true })
  }

  private async pickQuestions(type: string, forecastId: string, recent: Entity<MockTestType>[]): Promise<Picked[]> {
    const picked: Picked[] = []
    const withPart1 = type === MOCK_TEST_TYPE.MOCK_PART_1 || type === MOCK_TEST_TYPE.FULL_TEST
    const withPart2 = type !== MOCK_TEST_TYPE.MOCK_PART_1
    const withPart3 = type === MOCK_TEST_TYPE.MOCK_PART_3 || type === MOCK_TEST_TYPE.FULL_TEST

    if (withPart1) {
      const excludeTopicIds = recent.flatMap((test) =>
        test.items.map((item) => item.question.topicId).filter((id): id is string => !!id)
      )
      const topics = await this.forecastTopicService.getRandomTopics(
        forecastId,
        excludeTopicIds,
        MOCK_TEST_QUESTIONS.part1Topics,
        MOCK_TEST_QUESTIONS.part1PerTopic
      )
      const perTopic = await Promise.all(
        topics.map((topic: { id: string }) =>
          this.forecastQuestionService.getRandomPart1Questions(topic.id, MOCK_TEST_QUESTIONS.part1PerTopic)
        )
      )
      for (const links of perTopic) {
        for (const link of links as { questionId: string }[])
          picked.push({ part: PART_KIND.ONE, questionId: link.questionId })
      }
    }

    if (withPart2) {
      const excludeCardIds = recent.flatMap((test) =>
        test.items.filter((item) => item.part === PART_KIND.TWO).map((item) => item.questionId)
      )
      const card = await this.forecastQuestionService.getRandomPart2Question(
        forecastId,
        excludeCardIds,
        withPart3 ? MOCK_TEST_QUESTIONS.part3 : 0
      )
      if (type !== MOCK_TEST_TYPE.MOCK_PART_3) picked.push({ part: PART_KIND.TWO, questionId: card.questionId })

      if (withPart3) {
        const part3 = await this.forecastQuestionService.getRandomPart3Questions(
          forecastId,
          card.questionId,
          MOCK_TEST_QUESTIONS.part3
        )
        for (const link of part3 as { questionId: string }[])
          picked.push({ part: PART_KIND.THREE, questionId: link.questionId })
      }
    }

    return picked
  }

  public async findById(mockTestId: string) {
    const mockTest = await this.mockTestRepository.findById(mockTestId)
    if (!mockTest) throw new AppError(ERROR_CODES.NOT_FOUND, 'Mock test not found')
    return mockTest
  }

  private async findOwned(userId: string, mockTestId: string) {
    const mockTest = await this.findById(mockTestId)
    if (mockTest.userId !== userId) throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not own this mock test')
    return mockTest
  }

  public async getList(userId: string, queryOptions: MockTestQueryType) {
    const { data, meta } = await this.mockTestRepository.list(MOCK_TEST_LIST, queryOptions, {
      userId,
      ...PAID_TESTS_ONLY
    })
    return { data: data.map((test) => this.mockTestMapper.toResponse(test)), meta }
  }

  public async getDetails(userId: string, mockTestId: string) {
    const mockTest = await this.findOwned(userId, mockTestId)
    const attempts = await this.attemptService.getAttemptsByMockTestId(mockTestId)
    return this.mockTestMapper.toResponse(mockTest, { attempts, withItems: true })
  }

  public async getActiveSession(userId: string) {
    const active = await this.mockTestRepository.findOne(
      { userId, ...PAID_TESTS_ONLY, status: { $in: [MOCK_TEST_STATUS.NOT_STARTED, MOCK_TEST_STATUS.IN_PROGRESS] } },
      { sort: { createdAt: -1 } }
    )
    return active ? this.mockTestMapper.toResponse(active) : null
  }

  private async getRecentMockTests(userId: string, limit: number) {
    return await this.mockTestRepository.findMany({ userId }, { sort: { createdAt: -1 }, limit })
  }

  public async getCurrentQuestion(userId: string, mockTestId: string) {
    const mockTest = await this.findOwned(userId, mockTestId)

    const isRetry = mockTest.status === MOCK_TEST_STATUS.RETRY
    const index = isRetry ? await this.attemptService.findFailedOrder(mockTestId) : mockTest.currentQuestionIndex
    const isOpen = OPEN_MOCK_TEST_STATUSES.includes(mockTest.status) && !isExpired(mockTest)
    const current = isOpen || isRetry ? mockTest.items[index] : undefined
    if (!current) return await this.finishedQuestion(mockTest.voiceId)

    const previous = index > 0 ? mockTest.items[index - 1] : undefined
    const transitionKey = isRetry ? null : this.transitionKey(current, previous)
    const texts = [current.question.content, ...(transitionKey ? [INSTRUCTION_SCRIPTS[transitionKey]] : [])]
    const [questionAudio, transitionAudio] = await this.voiceService.getAudios(mockTest.voiceId, texts, {
      partial: true
    })

    return {
      isFinished: false,
      instruction: transitionAudio?.audioUrl ?? null,
      mode: mockTest.type,
      questionIndex: index,
      totalQuestions: mockTest.items.length,
      question: {
        id: current.questionId,
        questionId: current.questionId,
        part: current.part,
        content: current.question.content,
        bulletPoints: current.question.bulletPoints?.length ? current.question.bulletPoints : undefined,
        audioUrl: questionAudio?.audioUrl ?? null,
        note: current.part === PART_KIND.TWO ? (current.note ?? '') : undefined
      }
    }
  }

  public async saveNote(userId: string, mockTestId: string, data: SaveMockTestNoteBodyType): Promise<void> {
    await this.findOwned(userId, mockTestId)
    const saved = await this.mockTestRepository.updateOne(
      {
        _id: mockTestId,
        status: { $in: [...ANSWERABLE_MOCK_TEST_STATUSES] },
        items: { $elemMatch: { questionId: data.questionId, part: PART_KIND.TWO } }
      },
      { $set: { 'items.$.note': data.note } }
    )
    if (!saved) throw new AppError(ERROR_CODES.BAD_REQUEST, 'This question does not take notes')
  }

  private transitionKey(current: Item, previous?: Item): ScriptKey | null {
    if (!previous) {
      if (current.part === PART_KIND.ONE) return INSTRUCTION_KEYS.PART1_INTRO
      if (current.part === PART_KIND.TWO) return INSTRUCTION_KEYS.PART2_INTRO
      return INSTRUCTION_KEYS.PART3_INTRO
    }
    if (current.part > previous.part) {
      return current.part === PART_KIND.TWO ? INSTRUCTION_KEYS.PART2_INTRO : INSTRUCTION_KEYS.PART3_INTRO
    }
    if (current.part === PART_KIND.ONE && previous.part === PART_KIND.ONE) {
      const sameTopic = String(current.question.topicId) === String(previous.question.topicId)
      return sameTopic ? null : INSTRUCTION_KEYS.NEW_TOPIC
    }
    return null
  }

  private async finishedQuestion(voiceId: string) {
    const [wellDone] = await this.voiceService.getAudios(voiceId, [INSTRUCTION_SCRIPTS.wellDone], { partial: true })
    return { isFinished: true, instruction: wellDone?.audioUrl ?? null, question: null }
  }

  public async refreshStatus(mockTestId: string): Promise<void> {
    const mockTest = await this.mockTestRepository.findById(mockTestId)
    if (!mockTest) return

    const attempts = await this.attemptService.findByMockTestId(mockTestId)
    if (attempts.length < mockTest.items.length) return
    if (
      attempts.some((attempt) => attempt.status === ATTEMPT_STATUS.PENDING || attempt.status === ATTEMPT_STATUS.SCORING)
    ) {
      return
    }

    const allDone = attempts.every((attempt) => attempt.status === ATTEMPT_STATUS.DONE)
    if (!allDone) {
      if (isLevelTest(mockTest.type)) await this.askAgain(mockTestId)
      return
    }
    if (mockTest.scoringQueuedAt) return

    const queued = await this.mockTestRepository.updateOne(
      { _id: mockTestId, scoringQueuedAt: null, status: MOCK_TEST_STATUS.PROCESSING },
      { $set: { scoringQueuedAt: new Date() } }
    )
    if (queued) await this.practiceProducer.aggregateMockTest({ mockTestId })
  }

  private async askAgain(mockTestId: string): Promise<void> {
    const test = await this.mockTestRepository.transition(mockTestId, MOCK_TEST_STATUS.RETRY)
    if (!test) return

    this.notifier.mockTest(test)
    try {
      await this.notifier.levelTestFailed(test)
    } catch (error) {
      logger.warn(`[practice] retry notification failed for level test ${mockTestId}`, error)
    }
  }

  public async aggregate(mockTestId: string): Promise<void> {
    const mockTest = await this.mockTestRepository.findById(mockTestId)
    if (!mockTest) return

    const attempts = await this.attemptService.findByMockTestId(mockTestId)
    const allDone = attempts.length === mockTest.items.length && attempts.every((a) => a.status === ATTEMPT_STATUS.DONE)
    if (!allDone) {
      logger.warn(`[practice] mock test ${mockTestId} is not complete, aggregation skipped`)
      return
    }

    const completed = await this.mockTestRepository.transition(mockTestId, MOCK_TEST_STATUS.COMPLETED, {
      $set: { result: aggregateResult(attempts), finishedAt: new Date() }
    })
    if (!completed) return

    this.notifier.mockTest(completed)
    try {
      await this.notifier.mockTestCompleted(completed)
    } catch (error) {
      logger.warn(`[practice] completion notification failed for mock test ${mockTestId}`, error)
    }
  }
}
