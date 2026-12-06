import { Entity } from '~/core/persistence/entity.util'
import { delay, inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { IAttemptRepository } from './attempt.repository.interface'
import { IAttemptAnalysisRepository } from '../../assessment/attempt-analysis.repository.interface'
import { AttemptQueryType, CreateAttemptBodyType, GetTopAttemptQueryType, GetWordAudioQueryType } from './attempt.type'
import { SpeakingSessionService } from '../mock-test/speaking-session.service'
import { AppError } from '~/core/errors/app.error'
import { StatusCodes } from 'http-status-codes'
import { ForecastQuestionService } from '../../content/forecast-question/forecast-question.service'
import { FileService } from '../../file/file.service'
import { AttemptMapper } from './attempt.mapper'
import { ANALYSIS_PROFILE, AnalysisProfile, ATTEMPT_STATUS } from './attempt.constants'
import {
  SESSION_STATUS,
  SPEAKING_SESSION_MODE,
  MAX_RETRY,
  MAX_QUESTIONS_PER_SESSION
} from '../mock-test/speaking-session.constants'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE } from '../../billing/wallet/credit-log.constants'
import { SpeakingProducer } from '~/modules/practice/jobs/speaking.producer'
import type { AudioFileType } from '../../file/file.model'
import { ForecastQuestionResponseDto } from '../../content/forecast-question/forecast-question.dto'
import { QueryBuilder } from '~/core/persistence/query.builder'
import type { AttemptType } from './attempt.model'
import { AccountService } from '../../account/account.service'
import { CreditLogService } from '../../billing/wallet/credit-log.service'
import { GeneratedAudioService } from '../../tts/generated-audio.service'
import { calculateCreditCost } from '../../billing/wallet/credit.util'
import { AttemptResponseDto } from './attempt.dto'

@singleton()
export class AttemptService {
  constructor(
    @inject(TOKENS.IAttemptRepository)
    private readonly attemptRepository: IAttemptRepository,
    @inject(TOKENS.IAttemptAnalysisRepository)
    private readonly attemptAnalysisRepository: IAttemptAnalysisRepository,
    @inject(delay(() => SpeakingSessionService))
    private readonly speakingSessionService: SpeakingSessionService,
    private readonly forecastQuestionService: ForecastQuestionService,
    private readonly fileService: FileService,
    private readonly attemptMapper: AttemptMapper,
    private readonly speakingProducer: SpeakingProducer,
    private readonly accountService: AccountService,
    private readonly creditLogService: CreditLogService,
    private readonly generatedAudioService: GeneratedAudioService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async createNew(userId: string, data: CreateAttemptBodyType) {
    const [forecastQuestion, audioFile] = await Promise.all([
      this.forecastQuestionService.getDetails(data.forecastQuestionId),
      this.fileService.findById(data.audioFileId) as unknown as AudioFileType
    ])

    if (audioFile.ownerId?.toString() !== userId) {
      throw new AppError('You do not own this audio file', StatusCodes.FORBIDDEN)
    }

    let speakingSession = null
    let order = 1

    if (data.mode === SPEAKING_SESSION_MODE.MOCK) {
      if (!data.speakingSessionId) {
        throw new AppError('Speaking session ID is required for mock mode', StatusCodes.BAD_REQUEST)
      }

      speakingSession = await this.speakingSessionService.findById(data.speakingSessionId)

      if (speakingSession.userId.toString() !== userId) {
        throw new AppError('You do not own this session', StatusCodes.FORBIDDEN)
      }

      if (speakingSession.status === SESSION_STATUS.COMPLETED) {
        throw new AppError('This speaking session is already finished', StatusCodes.BAD_REQUEST)
      }

      order = speakingSession.currentQuestionIndex
    }

    let attempt = null
    try {
      attempt = await this.transactionRunner.run(async () => {
        if (data.mode === SPEAKING_SESSION_MODE.PRACTICE) {
          const pointsToDeduct = calculateCreditCost(data.mode, forecastQuestion.part)
          const account = await this.accountService.deductBalance(userId, pointsToDeduct)
          await this.creditLogService.create({
            userId: userId,
            type: CREDIT_LOG_TYPE.MINUS,
            amount: pointsToDeduct,
            description: `Luyện tập Speaking Part ${forecastQuestion.part}`,
            descriptionKey: 'credit_log.practice_deduct',
            descriptionMetadata: {
              part: forecastQuestion.part,
              questionId: forecastQuestion.id
            },
            refType: CREDIT_LOG_REF_TYPE.USAGE,
            refId: forecastQuestion.id,
            balanceBefore: account.balance + pointsToDeduct,
            balanceAfter: account.balance
          })
        }

        const attemptPayload = {
          userId: userId,
          mode: data.mode,
          speakingSessionId: speakingSession ? speakingSession.id : null,
          audioFileId: data.audioFileId,
          forecastQuestionId: data.forecastQuestionId,
          part: forecastQuestion.part ?? null,
          order,
          status: ATTEMPT_STATUS.PENDING,
          analysisProfile: this._resolveAnalysisProfile(data.mode),
          analysisVersion: 'v1',
          transcriptPreview: undefined,
          scores: {},
          analysisMeta: {}
        }

        const newAttempt = await this.attemptRepository.create(attemptPayload)

        if (data.mode === SPEAKING_SESSION_MODE.MOCK && speakingSession) {
          const totalQuestions = this.speakingSessionService.getSessionTotalQuestions(speakingSession.questions)
          const isLastQuestion = order === totalQuestions - 1

          const updateQuery: any = {
            $inc: { currentQuestionIndex: 1 }
          }
          if (isLastQuestion) {
            updateQuery.$set = {
              status: SESSION_STATUS.PROCESSING,
              finishedAt: new Date()
            }
          } else if (speakingSession.status === SESSION_STATUS.NOT_STARTED) {
            updateQuery.$set = { status: SESSION_STATUS.IN_PROGRESS }
          }

          await this.speakingSessionService.updateOne({ _id: speakingSession.id }, updateQuery)
        }

        return newAttempt
      })
    } catch (error: any) {
      if (error.code === 11000) {
        throw new AppError('You have already submitted an answer for this question', StatusCodes.CONFLICT)
      }
      throw error
    }

    await this.speakingProducer.transcribe({
      attemptId: attempt!.id,
      audioUrl: audioFile.aiAudioUrl ?? audioFile.url,
      questionContent: this._getQuestionContent(forecastQuestion),
      part: forecastQuestion.part
    })

    return this.attemptMapper.toResponse(attempt!)
  }

  private _getQuestionContent(forecastQuestion: ForecastQuestionResponseDto): string {
    if (forecastQuestion.part === 2) {
      const bullets = (forecastQuestion.bulletPoints ?? []).map((b: any) => `- ${b}`).join('\n')
      return `${forecastQuestion.content}\n${bullets}`
    }

    if (forecastQuestion.part === 3) {
      return forecastQuestion.parent?.content
        ? `PART 2 TOPIC (context): ${forecastQuestion.parent.content}\n\nPART 3 QUESTION: ${forecastQuestion.content}`
        : forecastQuestion.content
    }

    return forecastQuestion.content
  }

  private _resolveAnalysisProfile(mode: string): AnalysisProfile {
    return mode === SPEAKING_SESSION_MODE.MOCK ? ANALYSIS_PROFILE.PREMIUM : ANALYSIS_PROFILE.STANDARD
  }

  public async getDetails(userId: string, attemptId: string) {
    const attempt = await this.attemptRepository.findById(attemptId, {
      populate: 'audioFileId'
    })
    if (!attempt) throw new AppError('Attempt not found', StatusCodes.NOT_FOUND)
    if (attempt.userId.toString() !== userId) throw new AppError('Forbidden', StatusCodes.FORBIDDEN)
    const analysis = await this.attemptAnalysisRepository.findOne(
      { attemptId: attemptId },
      {
        select: [
          'transcription.scoringTranscript',
          'evaluation',
          'speechAnalysis.fluencyMetrics',
          'pronunciationAssessment.scores',
          'pronunciationAssessment.words.wordIndex',
          'pronunciationAssessment.words.word',
          'pronunciationAssessment.words.accuracyScore',
          'pronunciationAssessment.words.errorType',
          'pronunciationAssessment.words.offset',
          'pronunciationAssessment.words.duration',
          'pronunciationAssessment.words.punctuationAfter',
          'pronunciationAssessment.words.expectedIpa',
          'pronunciationAssessment.words.spokenIpa',
          'pronunciationAssessment.words.phonemes.phoneme',
          'pronunciationAssessment.words.phonemes.expectedIpa',
          'pronunciationAssessment.words.phonemes.spokenIpa',
          'pronunciationAssessment.words.phonemes.accuracyScore'
        ].join(' ')
      }
    )
    return this.attemptMapper.toDetailResponse(attempt, analysis)
  }

  public async getList(userId: string, queryOptions: AttemptQueryType) {
    const { limit, page, sortBy, forecastQuestionId, speakingSessionId } = queryOptions || {}

    const qb = new QueryBuilder<AttemptType>()

    const { filter, options } = qb
      .applyFilters({ userId, forecastQuestionId, speakingSessionId })
      .populate('audioFileId')
      .sort(sortBy, 'desc')
      .build()

    const { data, pagination } = await this.attemptRepository.paginate(filter, page, limit, options)

    return {
      data: this.attemptMapper.toResponseList(data),
      pagination
    }
  }

  public async getTopAttemptsByQuestion(data: GetTopAttemptQueryType) {
    const qb = new QueryBuilder<AttemptType>()

    const { filter, options } = qb
      .where('forecastQuestionId', data.forecastQuestionId)
      .where('status', ATTEMPT_STATUS.DONE)
      .where('isPublic', true)
      .whereGte('scores.overall', data.band)
      .whereLt('scores.overall', data.band + 1)
      .sort('scores.overall', 'desc')
      .sort('createdAt', 'desc')
      .limit(10)
      .populate('audioFileId')
      .populate({
        path: 'userId',
        populate: {
          path: 'avatarId'
        }
      })
      .build()

    const result = await this.attemptRepository.findMany(filter, options)
    return this.attemptMapper.toLeaderboardResponseList(result)
  }

  public async toggleShareStatus(userId: string, attemptId: string, isPublic: boolean) {
    const attempt = await this.attemptRepository.findById(attemptId)
    if (!attempt) throw new AppError('Attempt not found', StatusCodes.NOT_FOUND)
    if (attempt.userId.toString() !== userId) {
      throw new AppError('You do not own this attempt', StatusCodes.FORBIDDEN)
    }
    if (attempt.status !== ATTEMPT_STATUS.DONE) {
      throw new AppError('You can only share fully evaluated attempts', StatusCodes.BAD_REQUEST)
    }
    const updatedAttempt = await this.attemptRepository.updateById(attemptId, { isPublic })
    return this.attemptMapper.toResponse(updatedAttempt!)
  }

  public async findBySpeakingSessionId(speakingSessionId: string) {
    return await this.attemptRepository.findMany({ speakingSessionId }, { limit: MAX_QUESTIONS_PER_SESSION })
  }

  public async getWordAudio(userId: string, attemptId: string, data: GetWordAudioQueryType) {
    const attempt = await this.attemptRepository.findById(attemptId)
    if (!attempt) throw new AppError('Attempt not found', StatusCodes.NOT_FOUND)
    if (attempt.userId.toString() !== userId) throw new AppError('Forbidden', StatusCodes.FORBIDDEN)

    const analysis = await this.attemptAnalysisRepository.findOne(
      { attemptId: attemptId },
      {
        select: [
          'pronunciationAssessment.words.wordIndex',
          'pronunciationAssessment.words.word',
          'pronunciationAssessment.words.accuracyScore',
          'pronunciationAssessment.words.errorType',
          'pronunciationAssessment.words.expectedIpa',
          'pronunciationAssessment.words.spokenIpa'
        ].join(' ')
      }
    )

    const word = analysis?.pronunciationAssessment?.words?.find((item) => item.wordIndex === data.wordIndex)
    if (!word) throw new AppError('Word assessment not found', StatusCodes.NOT_FOUND)

    if (!this._shouldGenerateWordAudio(word)) {
      throw new AppError('This word does not need pronunciation audio', StatusCodes.BAD_REQUEST)
    }

    const text = word.word?.trim()
    if (!text) throw new AppError('Word text is empty', StatusCodes.BAD_REQUEST)

    const audio = await this.generatedAudioService.getOrCreate({ text, voiceId: data.voiceId })

    return { audioUrl: audio.audioUrl }
  }

  private _shouldGenerateWordAudio(word: any) {
    const hasErrorType = !!word.errorType && word.errorType !== 'None'
    const hasLowAccuracy = typeof word.accuracyScore === 'number' && word.accuracyScore < 80
    const hasIpaMismatch = !!word.expectedIpa && !!word.spokenIpa && word.expectedIpa.trim() !== word.spokenIpa.trim()

    return hasErrorType || hasLowAccuracy || hasIpaMismatch
  }

  public async getAttemptsBySessionId(speakingSessionId: string): Promise<AttemptResponseDto[]> {
    const attempts = await this.attemptRepository.findMany(
      { speakingSessionId: speakingSessionId },
      {
        sort: { order: 1 },
        limit: MAX_QUESTIONS_PER_SESSION,
        populate: [
          { path: 'audioFileId' },
          {
            path: 'forecastQuestionId',
            populate: [
              {
                path: 'questionId',
                populate: { path: 'parentId' }
              }
            ]
          }
        ]
      }
    )

    return this.attemptMapper.toResponseList(attempts)
  }

  public async retryAttemptById(userId: string, attemptId: string) {
    const attempt = await this.attemptRepository.findById(attemptId)
    if (!attempt) throw new AppError('Attempt not found', StatusCodes.NOT_FOUND)
    if (attempt.userId.toString() !== userId) {
      throw new AppError('You do not own this attempt', StatusCodes.FORBIDDEN)
    }
    if (attempt.status !== ATTEMPT_STATUS.FAILED) {
      throw new AppError('Only failed attempts can be retried', StatusCodes.BAD_REQUEST)
    }
    if (attempt.refundedAt) {
      throw new AppError('Cannot retry a refunded attempt', StatusCodes.BAD_REQUEST)
    }
    if (attempt.retryCount != null && attempt.retryCount >= MAX_RETRY) {
      throw new AppError('Max retry attempts reached for this attempt', StatusCodes.BAD_REQUEST)
    }

    const updatedAttempt = await this.attemptRepository.updateById(attemptId, {
      $inc: { retryCount: 1 }
    })

    await this.retryAttempt(updatedAttempt!)
    return this.attemptMapper.toResponse(updatedAttempt!)
  }

  public async retryAttempt(attempt: Entity<AttemptType>) {
    const failedStage = attempt.analysisMeta?.failedStage || 'transcribe'

    await this.attemptRepository.updateById(attempt.id, {
      $set: {
        status: ATTEMPT_STATUS.PROCESSING,
        'analysisMeta.currentStage': failedStage
      },
      $unset: {
        'analysisMeta.error': 1,
        'analysisMeta.failedStage': 1,
        'analysisMeta.finishedAt': 1
      }
    })

    const questionDetails = await this.forecastQuestionService.getDetails(attempt.forecastQuestionId.toString())
    const audioFile = (await this.fileService.findById(attempt.audioFileId?.toString() || '')) as any
    const audioUrl = audioFile.aiAudioUrl ?? audioFile.url
    const questionContent = this._getQuestionContent(questionDetails)

    if (failedStage === 'transcribe') {
      await this.speakingProducer.transcribe({
        attemptId: attempt.id,
        audioUrl,
        questionContent,
        part: attempt.part
      })
    } else if (failedStage === 'assess') {
      const analysis = await this.attemptAnalysisRepository.findOne({ attemptId: attempt.id })
      const sttTranscript = analysis?.transcription?.sttTranscript || ''
      const normalizedReferenceText = analysis?.transcription?.normalizedReferenceText || sttTranscript

      await this.speakingProducer.assess({
        attemptId: attempt.id,
        transcript: normalizedReferenceText,
        referenceTranscript: sttTranscript,
        audioUrl,
        questionContent,
        part: attempt.part
      })
    } else if (failedStage === 'evaluate') {
      const analysis = await this.attemptAnalysisRepository.findOne({ attemptId: attempt.id })
      const scoringTranscript = analysis?.transcription?.scoringTranscript || ''
      const speechAnalysis = analysis?.speechAnalysis

      await this.speakingProducer.evaluate({
        attemptId: attempt.id,
        transcript: scoringTranscript,
        questionContent,
        speechAnalysis: speechAnalysis as any,
        part: attempt.part
      })
    }
  }
}
