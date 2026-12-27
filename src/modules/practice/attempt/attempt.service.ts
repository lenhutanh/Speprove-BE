import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import type { Entity } from '~/core/persistence/entity.util'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import {
  AssessmentService,
  AUDIO_GATE_DECISION,
  AUDIO_GATE_REJECT_REASON,
  AudioQualityGateService
} from '../../assessment/public'
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, PRICING_TYPE, WalletService } from '~/modules/billing/public'
import { QuestionService } from '../../content/public'
import { VoiceService } from '../../content/voice/voice.service'
import { FILE_PURPOSE, FileService, PUBLIC_FILE_URL_SELECT } from '../../file/public'
import {
  ANSWERABLE_MOCK_TEST_STATUSES,
  isLevelTest,
  MOCK_TEST_STATUS,
  OPEN_MOCK_TEST_STATUSES
} from '../mock-test/mock-test.constants'
import type { IMockTestRepository } from '../mock-test/mock-test.repository.interface'
import { isExpired } from '../mock-test/mock-test.util'
import { ATTEMPT_KIND, ATTEMPT_STATUS, LEADERBOARD_SIZE } from './attempt.constants'
import type { AttemptDetailResponseDto, AttemptLeaderboardDto, AttemptResponseDto } from './attempt.dto'
import { AttemptMapper } from './attempt.mapper'
import type { AttemptType, QuestionSnapshot } from './attempt.model'
import type { IAttemptRepository } from './attempt.repository.interface'
import type {
  AttemptQueryType,
  CreateAttemptBodyType,
  GetTopAttemptQueryType,
  GetWordAudioQueryType
} from './attempt.type'
import { buildQuestionPrompt, isWordless, toSnapshot } from './attempt.util'
import { ATTEMPT_LIST } from './attempt.validation'
import { ATTEMPT_TOKENS } from '~/modules/practice/attempt/attempt.constants'
import { MOCK_TEST_TOKENS } from '~/modules/practice/mock-test/mock-test.constants'

const ALREADY_ANSWERED = 'You have already submitted an answer for this question'
const WORD_AUDIO_ACCURACY_LIMIT = 80

@singleton()
export class AttemptService {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    @inject(MOCK_TEST_TOKENS.IMockTestRepository) private readonly mockTestRepository: IMockTestRepository,
    private readonly questionService: QuestionService,
    private readonly fileService: FileService,
    private readonly assessmentService: AssessmentService,
    private readonly audioQualityGateService: AudioQualityGateService,
    private readonly walletService: WalletService,
    private readonly voiceService: VoiceService,
    private readonly attemptMapper: AttemptMapper,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async submit(userId: string, data: CreateAttemptBodyType, idempotencyKey?: string) {
    if (idempotencyKey) {
      const existing = await this.attemptRepository.findOne({ userId, idempotencyKey })
      if (existing) return { attempt: this.attemptMapper.toResponse(existing), created: false }
    }

    const audio = await this.fileService.getAudioForOwner(data.audioFileId, userId)

    const target = data.mockTestId
      ? await this.resolveMockTarget(userId, data.mockTestId, data.questionId)
      : await this.resolvePracticeTarget(data.questionId, data.forecastId)

    const gate = await this.audioQualityGateService.check({
      audioUrl: audio.url,
      fileId: audio.fileId
    })
    if (gate.decision === AUDIO_GATE_DECISION.REJECT) {
      try {
        await this.fileService.markDeleted([audio.fileId])
      } catch (error) {
        logger.warn({ err: error, fileId: audio.fileId }, 'Failed to mark rejected audio file as deleted')
      }
      throw new AppError(
        gate.reason === AUDIO_GATE_REJECT_REASON.UNREADABLE_AUDIO
          ? ERROR_CODES.UNREADABLE_AUDIO
          : ERROR_CODES.NO_SPEECH_DETECTED
      )
    }

    let attempt: Entity<AttemptType>
    try {
      attempt = await this.transactionRunner.run(async () => {
        await this.fileService.claimFiles(userId, FILE_PURPOSE.SPEAKING_AUDIO, [data.audioFileId])

        if (data.mockTestId && target.failedAttemptId) {
          return await this.answerAgain(target.failedAttemptId, data.mockTestId, data.audioFileId, idempotencyKey)
        }

        const created = await this.attemptRepository.create({
          userId,
          kind: target.kind,
          mockTestId: data.mockTestId ?? null,
          forecastId: target.forecastId,
          questionId: data.questionId,
          order: target.order,
          part: target.question.part,
          audioFileId: data.audioFileId,
          question: target.question,
          status: ATTEMPT_STATUS.PENDING,
          ...(idempotencyKey ? { idempotencyKey } : {})
        })

        if (data.mockTestId) {
          await this.advanceMockTest(data.mockTestId, target)
        } else {
          await this.walletService.charge({
            userId,
            pricing: { type: PRICING_TYPE.PRACTICE, part: target.question.part },
            refType: CREDIT_LOG_REF_TYPE.USAGE,
            refId: created.id,
            ...LEDGER_NOTE.practiceCharge(target.question.part, data.questionId)
          })
        }
        return created
      })
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const existing = idempotencyKey ? await this.attemptRepository.findOne({ userId, idempotencyKey }) : null
        if (existing) return { attempt: this.attemptMapper.toResponse(existing), created: false }
        throw new AppError(ERROR_CODES.CONFLICT, ALREADY_ANSWERED)
      }
      throw error
    }

    await this.enqueue(attempt)
    return { attempt: this.attemptMapper.toResponse(attempt), created: true }
  }

  /** The same answer with a new recording. The last one sends the test back to scoring. */
  private async answerAgain(attemptId: string, mockTestId: string, audioFileId: string, idempotencyKey?: string) {
    // Written first: of two answers sent at once, the second one reads again and sees that nothing is left
    const test = await this.mockTestRepository.updateOne(
      { _id: mockTestId, status: MOCK_TEST_STATUS.RETRY },
      { $set: { finishedAt: new Date() } }
    )
    const attempt =
      test &&
      (await this.attemptRepository.transition(
        attemptId,
        ATTEMPT_STATUS.PENDING,
        {
          $set: {
            audioFileId,
            summary: null,
            failure: null,
            reconcileTries: 0,
            ...(idempotencyKey && { idempotencyKey })
          }
        },
        { mockTestId }
      ))
    if (!attempt) throw new AppError(ERROR_CODES.CONFLICT, ALREADY_ANSWERED)

    await this.assessmentService.restart(attemptId)
    const left = await this.attemptRepository.count({ mockTestId, status: ATTEMPT_STATUS.FAILED })
    if (left === 0) await this.mockTestRepository.transition(mockTestId, MOCK_TEST_STATUS.PROCESSING)
    return attempt
  }

  /** The place of the first answer that has to be recorded again, or -1. */
  public async findFailedOrder(mockTestId: string): Promise<number> {
    const failed = await this.attemptRepository.findOne(
      { mockTestId, status: ATTEMPT_STATUS.FAILED },
      { sort: { order: 1 } }
    )
    return failed?.order ?? -1
  }

  public async enqueue(attempt: Pick<Entity<AttemptType>, 'id' | 'audioFileId' | 'part' | 'question'>) {
    try {
      await this.assessmentService.submit({
        attemptId: attempt.id,
        audioFileId: attempt.audioFileId,
        questionContent: buildQuestionPrompt(attempt.question),
        part: attempt.part
      })
    } catch (error) {
      logger.error(`[attempt] could not queue attempt ${attempt.id}; the reconciler will retry`, error)
    }
  }

  private async resolvePracticeTarget(questionId: string, forecastId?: string) {
    const [summary] = await this.questionService.getSummaries([questionId])
    return {
      kind: ATTEMPT_KIND.PRACTICE,
      order: 0,
      forecastId: forecastId ?? null,
      question: toSnapshot(summary),
      isLast: false,
      failedAttemptId: null
    }
  }

  private async resolveMockTarget(userId: string, mockTestId: string, questionId: string) {
    const mockTest = await this.mockTestRepository.findById(mockTestId)
    if (!mockTest) throw new AppError(ERROR_CODES.NOT_FOUND, 'Mock test not found')
    if (mockTest.userId !== userId) throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not own this mock test')
    if (!ANSWERABLE_MOCK_TEST_STATUSES.includes(mockTest.status) || isExpired(mockTest)) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'This mock test is not accepting answers')
    }

    const failed =
      mockTest.status === MOCK_TEST_STATUS.RETRY
        ? await this.attemptRepository.findOne({ mockTestId, questionId, status: ATTEMPT_STATUS.FAILED })
        : null
    const order = failed?.order ?? mockTest.currentQuestionIndex
    const item = mockTest.items[order]
    if (!item || item.questionId !== questionId) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'This is not the current question of the mock test')
    }

    return {
      kind: isLevelTest(mockTest.type) ? ATTEMPT_KIND.LEVEL_TEST : ATTEMPT_KIND.MOCK_TEST,
      order,
      forecastId: String(mockTest.forecastId),
      question: item.question as unknown as QuestionSnapshot,
      isLast: order === mockTest.items.length - 1,
      failedAttemptId: failed?.id ?? null
    }
  }

  private async advanceMockTest(mockTestId: string, target: { order: number; isLast: boolean }) {
    const advanced = target.isLast
      ? await this.mockTestRepository.transition(
          mockTestId,
          MOCK_TEST_STATUS.PROCESSING,
          { $set: { finishedAt: new Date() }, $inc: { currentQuestionIndex: 1 } },
          { currentQuestionIndex: target.order }
        )
      : await this.mockTestRepository.transition(
          mockTestId,
          MOCK_TEST_STATUS.IN_PROGRESS,
          { $inc: { currentQuestionIndex: 1 } },
          { currentQuestionIndex: target.order }
        )

    if (advanced) return

    const current = await this.mockTestRepository.findById(mockTestId)
    if (!current || !OPEN_MOCK_TEST_STATUSES.includes(current.status)) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'This mock test is not accepting answers')
    }
    throw new AppError(ERROR_CODES.CONFLICT, ALREADY_ANSWERED)
  }

  public async getDetails(userId: string, attemptId: string): Promise<AttemptDetailResponseDto> {
    const attempt = await this.findOwned(userId, attemptId)
    const [result, audioUrl] = await Promise.all([
      this.assessmentService.getResult(attemptId),
      this.fileService.getDownloadUrl(attempt.audioFileId)
    ])
    return this.attemptMapper.toDetailResponse(attempt, result, audioUrl)
  }

  public async listPracticeHistory(userId: string, query: AttemptQueryType) {
    const { data, meta } = await this.attemptRepository.list(ATTEMPT_LIST, query, { userId, mockTestId: null })
    return { data: data.map((attempt) => this.attemptMapper.toResponse(attempt)), meta }
  }

  public async getTopAttemptsByQuestion({
    questionId,
    band
  }: GetTopAttemptQueryType): Promise<AttemptLeaderboardDto[]> {
    await this.questionService.getSummary(questionId)

    const attempts = await this.attemptRepository.findMany(
      {
        questionId,
        status: ATTEMPT_STATUS.DONE,
        isPublic: true,
        'summary.overall': { $gte: band, $lt: band + 1 }
      },
      {
        sort: { 'summary.overall': -1, _id: -1 },
        limit: LEADERBOARD_SIZE,
        populate: [
          {
            path: 'userId',
            select: 'fullName avatarId',
            populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
          }
        ]
      }
    )

    const urls = await Promise.all(attempts.map((attempt) => this.fileService.getDownloadUrl(attempt.audioFileId)))
    return attempts.map((attempt, index) => this.attemptMapper.toLeaderboardResponse(attempt, urls[index]))
  }

  public async toggleShareStatus(userId: string, attemptId: string, isPublic: boolean) {
    const attempt = await this.findOwned(userId, attemptId)
    if (attempt.status !== ATTEMPT_STATUS.DONE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'You can only share fully evaluated attempts')
    }
    const updated = await this.attemptRepository.updateById(attemptId, { isPublic })
    return this.attemptMapper.toResponse(updated!)
  }

  public async findByMockTestId(mockTestId: string) {
    return await this.attemptRepository.findMany({ mockTestId }, { sort: { order: 1 }, limit: 50 })
  }

  public async summarizeWordless(
    mockTestIds: string[]
  ): Promise<Map<string, { wordless: number; spokenParts: Set<number> }>> {
    if (mockTestIds.length === 0) return new Map()
    const attempts = await this.attemptRepository.findMany(
      { mockTestId: { $in: mockTestIds } },
      { select: 'mockTestId part summary.transcriptPreview', limit: MAX_READ }
    )
    const summaries = new Map(mockTestIds.map((id) => [id, { wordless: 0, spokenParts: new Set<number>() }]))
    for (const { mockTestId, part, summary } of attempts) {
      const entry = mockTestId ? summaries.get(mockTestId) : undefined
      if (!entry) continue
      if (isWordless(summary)) entry.wordless++
      else entry.spokenParts.add(part)
    }
    return summaries
  }

  public async getAttemptsByMockTestId(mockTestId: string): Promise<AttemptResponseDto[]> {
    const attempts = await this.findByMockTestId(mockTestId)
    return attempts.map((attempt) => this.attemptMapper.toResponse(attempt))
  }

  public async getWordAudio(userId: string, attemptId: string, data: GetWordAudioQueryType) {
    await this.findOwned(userId, attemptId)
    const result = await this.assessmentService.getResult(attemptId)
    const word = result?.wordAssessments?.find((item) => item.wordIndex === data.wordIndex)
    if (!word) throw new AppError(ERROR_CODES.NOT_FOUND, 'Word assessment not found')

    const hasErrorType = !!word.errorType && word.errorType !== 'None'
    const hasLowAccuracy = typeof word.accuracyScore === 'number' && word.accuracyScore < WORD_AUDIO_ACCURACY_LIMIT
    const hasIpaMismatch = !!word.expectedIpa && !!word.spokenIpa && word.expectedIpa.trim() !== word.spokenIpa.trim()
    if (!hasErrorType && !hasLowAccuracy && !hasIpaMismatch) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'This word does not need pronunciation audio')
    }

    const text = word.word?.trim()
    if (!text) throw new AppError(ERROR_CODES.BAD_REQUEST, 'Word text is empty')

    const audio = await this.voiceService.getAudio(data.voiceId, text)
    return { audioUrl: audio.audioUrl }
  }

  private async findOwned(userId: string, attemptId: string) {
    const attempt = await this.attemptRepository.findById(attemptId)
    if (!attempt) throw new AppError(ERROR_CODES.NOT_FOUND, 'Attempt not found')
    if (attempt.userId !== userId) throw new AppError(ERROR_CODES.FORBIDDEN, 'You do not own this attempt')
    return attempt
  }
}
