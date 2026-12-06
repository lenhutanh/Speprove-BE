import { Entity } from '~/core/persistence/entity.util'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { ATTEMPT_STATUS } from '../practice/attempt/attempt.constants'
import { PART_KIND } from '../content/question/question.constants'
import {
  SESSION_STATUS,
  SPEAKING_SESSION_MODE,
  MAX_RETRY,
  MAX_QUESTIONS_PER_SESSION
} from '../practice/mock-test/speaking-session.constants'
import { AzurePronunciationAssessmentProvider } from '~/modules/assessment/adapters/speech-assessment/azure-pronunciation-assessment.provider'
import { SpeakingProducer } from '~/modules/practice/jobs/speaking.producer'
import {
  AssessJobData,
  EvaluateJobData,
  ScoreSessionJobData,
  TranscribeJobData
} from '~/modules/practice/jobs/speaking-job.type'
import { SpeechMapper } from './speech.mapper'
import { IAttemptRepository } from '../practice/attempt/attempt.repository.interface'
import { IAttemptAnalysisRepository } from './attempt-analysis.repository.interface'
import { ISpeakingSessionRepository } from '../practice/mock-test/speaking-session.repository.interface'
import { ISTTProvider } from '~/modules/assessment/adapters/stt/stt.provider.interface'
import { LLMEvaluator } from '~/modules/assessment/adapters/evaluator/llm-evaluator.service'
import { SpeakingSessionService } from '../practice/mock-test/speaking-session.service'
import { normalizeForAssessment } from './speaking-analysis.util'
import { AccountService } from '../account/account.service'
import { CreditLogService } from '../billing/wallet/credit-log.service'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE } from '../billing/wallet/credit-log.constants'
import { calculateCreditCost } from '../billing/wallet/credit.util'
import type { AttemptType } from '../practice/attempt/attempt.model'
import { SocketService } from '~/core/realtime/socket.service'
import { SOCKET_EVENTS } from '~/modules/assessment/assessment.constants'
import { logger } from '~/core/logging/logger'

type AnalysisStage = 'transcribe' | 'assess' | 'evaluate' | 'score_session'

@singleton()
export class SpeakingAnalysisService {
  constructor(
    @inject(TOKENS.ISTTProvider)
    private readonly sttProvider: ISTTProvider,
    private readonly assessmentProvider: AzurePronunciationAssessmentProvider,
    private readonly speechMapper: SpeechMapper,
    private readonly speakingProducer: SpeakingProducer,
    @inject(TOKENS.IAttemptRepository)
    private readonly attemptRepository: IAttemptRepository,
    @inject(TOKENS.IAttemptAnalysisRepository)
    private readonly attemptAnalysisRepository: IAttemptAnalysisRepository,
    @inject(TOKENS.ISpeakingSessionRepository)
    private readonly speakingSessionRepository: ISpeakingSessionRepository,
    private readonly speakingSessionService: SpeakingSessionService,
    private readonly llmEvaluator: LLMEvaluator,
    private readonly accountService: AccountService,
    private readonly creditLogService: CreditLogService,
    private readonly socketService: SocketService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async transcribe(data: TranscribeJobData, jobAttempts = 1, jobMaxAttempts = 1): Promise<void> {
    const { attemptId, audioUrl, questionContent, part } = data

    const updatedAttempt = await this.attemptRepository.updateById(attemptId, {
      $set: {
        status: ATTEMPT_STATUS.PROCESSING,
        'analysisMeta.startedAt': new Date(),
        'analysisMeta.currentStage': 'transcribe'
      },
      $unset: {
        'analysisMeta.error': 1,
        'analysisMeta.failedStage': 1
      }
    })

    if (updatedAttempt && updatedAttempt.mode === SPEAKING_SESSION_MODE.PRACTICE) {
      this.socketService.emit(updatedAttempt.userId.toString(), SOCKET_EVENTS.ATTEMPT_UPDATED, {
        attemptId,
        forecastQuestionId: updatedAttempt.forecastQuestionId.toString(),
        status: updatedAttempt.status,
        currentStage: updatedAttempt.analysisMeta?.currentStage
      })
    }

    try {
      const sttResult = await this.sttProvider.transcribe(audioUrl, questionContent)
      const { transcript } = sttResult
      const displayTranscript = transcript.trim()
      const normalizedReferenceText = normalizeForAssessment(transcript)

      await this.attemptRepository.updateById(attemptId, {
        transcriptPreview: displayTranscript,
        duration: sttResult.duration
      })

      await this.attemptAnalysisRepository.updateOne(
        { attemptId: attemptId },
        {
          $set: {
            attemptId: attemptId,
            'transcription.sttTranscript': transcript,
            'transcription.normalizedReferenceText': normalizedReferenceText,
            'transcription.confidence': sttResult.confidence,
            'transcription.segments': sttResult.segments ?? [],
            'transcription.metadata': {
              ...(sttResult.metadata ?? {}),
              duration: sttResult.duration
            },
            'providers.stt': sttResult.provider ?? {
              name: 'unknown',
              model: 'unknown'
            }
          }
        },
        { upsert: true }
      )

      logger.info('Finish transcribing at: ', Date.now())

      await this.speakingProducer.assess({
        attemptId,
        transcript: normalizedReferenceText,
        referenceTranscript: transcript,
        audioUrl,
        questionContent,
        part
      })
    } catch (error) {
      if (jobAttempts + 1 >= jobMaxAttempts) {
        await this._markAttemptFailed(attemptId, 'transcribe', error)
      }
      throw error
    }
  }

  public async assess(data: AssessJobData, jobAttempts = 1, jobMaxAttempts = 1): Promise<void> {
    const { attemptId, transcript, referenceTranscript, audioUrl, questionContent, part } = data

    const updatedAttempt = await this.attemptRepository.updateById(attemptId, {
      $set: {
        'analysisMeta.currentStage': 'assess'
      }
    })

    if (updatedAttempt && updatedAttempt.mode === SPEAKING_SESSION_MODE.PRACTICE) {
      this.socketService.emit(updatedAttempt.userId.toString(), SOCKET_EVENTS.ATTEMPT_UPDATED, {
        attemptId,
        forecastQuestionId: updatedAttempt.forecastQuestionId.toString(),
        status: updatedAttempt.status,
        currentStage: updatedAttempt.analysisMeta?.currentStage
      })
    }

    try {
      const result = await this.assessmentProvider.assess(audioUrl, transcript)
      const speechAnalysis = this.speechMapper.toSpeechAnalysis(result, transcript, questionContent, part)
      const display = this.speechMapper.buildDisplayTranscript(result.words, referenceTranscript ?? result.transcript)
      const displayTranscript = display.transcript || referenceTranscript?.trim() || result.transcript
      const scoringTranscript = this.speechMapper.buildScoringTranscript(display.words) || displayTranscript

      await this.attemptRepository.updateById(attemptId, {
        transcriptPreview: displayTranscript,
        'analysisMeta.currentStage': 'assess'
      })

      await this.attemptAnalysisRepository.updateOne(
        { attemptId: attemptId },
        {
          $set: {
            attemptId: attemptId,
            'transcription.azureTranscript': result.transcript,
            'transcription.scoringTranscript': scoringTranscript,
            'providers.pronunciation': {
              name: 'azure',
              model: 'speech-pronunciation-assessment',
              configVersion: 'ipa-nbest-v1'
            },
            pronunciationAssessment: {
              scores: {
                pronScore: result.pronunciationScore,
                accuracyScore: result.accuracyScore,
                fluencyScore: result.fluencyScore,
                completenessScore: result.completenessScore,
                prosodyScore: result.prosody?.score
              },
              words: display.words,
              prosodyFeedback: result.prosody?.feedback,
              raw: result.raw
            },
            speechAnalysis
          }
        },
        { upsert: true }
      )

      logger.info('Finishing assessing at: ', Date.now())

      await this.speakingProducer.evaluate({
        attemptId,
        transcript: scoringTranscript,
        questionContent,
        speechAnalysis,
        part
      })
    } catch (error) {
      if (jobAttempts + 1 >= jobMaxAttempts) {
        await this._markAttemptFailed(attemptId, 'assess', error)
      }
      throw error
    }
  }

  async evaluate(data: EvaluateJobData, jobAttempts = 1, jobMaxAttempts = 1): Promise<void> {
    const { attemptId, questionContent, speechAnalysis, transcript, part } = data

    const updatedAttemptStage = await this.attemptRepository.updateById(attemptId, {
      $set: {
        'analysisMeta.currentStage': 'evaluate'
      }
    })

    if (updatedAttemptStage && updatedAttemptStage.mode === SPEAKING_SESSION_MODE.PRACTICE) {
      this.socketService.emit(updatedAttemptStage.userId.toString(), SOCKET_EVENTS.ATTEMPT_UPDATED, {
        attemptId,
        forecastQuestionId: updatedAttemptStage.forecastQuestionId.toString(),
        status: updatedAttemptStage.status,
        currentStage: updatedAttemptStage.analysisMeta?.currentStage
      })
    }

    try {
      const analysis = await this.attemptAnalysisRepository.findOne(
        { attemptId: attemptId },
        { select: 'transcription.scoringTranscript pronunciationAssessment.words' }
      )
      const scoringTranscript = analysis?.transcription?.scoringTranscript || transcript

      const { evaluation, warnings, isValid } = await this.llmEvaluator.evaluate({
        question: questionContent,
        speechAnalysis,
        assessmentWords: analysis?.pronunciationAssessment?.words,
        transcript: scoringTranscript,
        part
      })

      if (!isValid) {
        await this.attemptAnalysisRepository.updateOne(
          { attemptId: attemptId },
          {
            $set: {
              attemptId: attemptId,
              evaluation
            }
          },
          { upsert: true }
        )

        const validationError = new Error(`LLM evaluator output failed backend validation for attempt ${attemptId}`)
        validationError.name = 'EvaluatorValidationError'
        throw validationError
      }

      await this.attemptAnalysisRepository.updateOne(
        { attemptId: attemptId },
        {
          $set: {
            attemptId: attemptId,
            evaluation,
            'providers.evaluator': {
              name: 'groq',
              model: 'openai/gpt-oss-120b',
              promptVersion: 'speaking-evaluation-v3'
            }
          }
        },
        { upsert: true }
      )

      const updatedAttempt = await this.attemptRepository.updateById(attemptId, {
        $set: {
          scores: {
            overall: evaluation.overall ?? null,
            fluency: evaluation.fluency?.band ?? null,
            pronunciation: evaluation.pronunciation?.band ?? null,
            lexical: evaluation.lexical?.band ?? null,
            grammar: evaluation.grammar?.band ?? null
          },
          'analysisMeta.finishedAt': new Date(),
          'analysisMeta.warnings': warnings,
          status: ATTEMPT_STATUS.DONE
        },
        $unset: {
          'analysisMeta.error': 1,
          'analysisMeta.failedStage': 1,
          'analysisMeta.currentStage': 1
        }
      })

      if (!updatedAttempt) throw new Error(`Attempt not found: ${attemptId}`)

      if (updatedAttempt.mode === SPEAKING_SESSION_MODE.PRACTICE) {
        this.socketService.emit(updatedAttempt.userId.toString(), SOCKET_EVENTS.ATTEMPT_UPDATED, {
          attemptId,
          forecastQuestionId: updatedAttempt.forecastQuestionId.toString(),
          status: updatedAttempt.status
        })
      }

      logger.info(`Finish evaluating attempt ${attemptId} at: `, Date.now())

      try {
        await this.speakingProducer.extractVocabulary({ attemptId })
      } catch (error) {
        logger.warn(`Skip enqueueing vocabulary extraction for attempt ${attemptId}: ${this._formatError(error)}`)
      }

      if (updatedAttempt.mode === SPEAKING_SESSION_MODE.MOCK && updatedAttempt.speakingSessionId) {
        const sessionId = updatedAttempt.speakingSessionId.toString()
        await this.speakingSessionService.refreshSessionStatus(sessionId)
      }
    } catch (error) {
      if (jobAttempts + 1 >= jobMaxAttempts) {
        const errorMessage =
          error instanceof Error && error.name === 'EvaluatorValidationError'
            ? 'LLM evaluator output failed backend validation'
            : error
        await this._markAttemptFailed(attemptId, 'evaluate', errorMessage)
      }
      throw error
    }
  }

  async scoreSession(data: ScoreSessionJobData): Promise<void> {
    const { speakingSessionId } = data
    const attempts = await this.attemptRepository.findMany({ speakingSessionId }, { limit: MAX_QUESTIONS_PER_SESSION })

    const allDone = attempts.every((a) => a.status === ATTEMPT_STATUS.DONE)
    if (!allDone || attempts.length === 0) {
      logger.warn(`[Job 4] Session ${speakingSessionId} is not complete or has no attempts. Skip.`)
      return
    }

    const getCriteriaAvg = (atts: typeof attempts, key: 'fluency' | 'pronunciation' | 'lexical' | 'grammar') => {
      const validScores = atts.map((a) => a.scores?.[key]).filter((b): b is number => b != null)
      return validScores.length > 0 ? validScores.reduce((sum, b) => sum + b, 0) / validScores.length : null
    }

    const p1Attempts = attempts.filter((a) => a.part === PART_KIND.ONE)
    const p2Attempts = attempts.filter((a) => a.part === PART_KIND.TWO)
    const p3Attempts = attempts.filter((a) => a.part === PART_KIND.THREE)

    const criteriaKeys = ['fluency', 'pronunciation', 'lexical', 'grammar'] as const
    const sessionCriteriaScores: Record<string, number> = {}

    for (const key of criteriaKeys) {
      const p1Score = getCriteriaAvg(p1Attempts, key)
      const p2Score = getCriteriaAvg(p2Attempts, key)
      const p3Score = getCriteriaAvg(p3Attempts, key)

      const validPartScores = [p1Score, p2Score, p3Score].filter((s): s is number => s !== null)
      sessionCriteriaScores[key] =
        validPartScores.length > 0 ? validPartScores.reduce((sum, s) => sum + s, 0) / validPartScores.length : 0
    }

    const sumOfCriteria = Object.values(sessionCriteriaScores).reduce((sum, score) => sum + score, 0)
    const finalAverage = sumOfCriteria / 4
    const overallBand = this._roundToHalf(finalAverage)

    const updatedSpeakingSession = await this.speakingSessionRepository.updateById(speakingSessionId, {
      result: {
        overall: overallBand,
        fluency: this._roundToHalf(sessionCriteriaScores.fluency),
        pronunciation: this._roundToHalf(sessionCriteriaScores.pronunciation),
        lexical: this._roundToHalf(sessionCriteriaScores.lexical),
        grammar: this._roundToHalf(sessionCriteriaScores.grammar)
      },
      status: SESSION_STATUS.COMPLETED,
      finishedAt: new Date()
    })

    if (updatedSpeakingSession) {
      this.socketService.emit(attempts[0].userId.toString(), SOCKET_EVENTS.MOCK_TEST_UPDATED, {
        speakingSessionId: updatedSpeakingSession.id,
        status: updatedSpeakingSession.status
      })
    }

    logger.info(
      `Session ${speakingSessionId} completed. Overall: ${overallBand} | FC: ${sessionCriteriaScores.fluency.toFixed(1)}, PR: ${sessionCriteriaScores.pronunciation.toFixed(1)}, LR: ${sessionCriteriaScores.lexical.toFixed(1)}, GRA: ${sessionCriteriaScores.grammar.toFixed(1)}`
    )
  }

  private _roundToHalf(value: number): number {
    return Math.round(value * 2) / 2
  }

  private async _markAttemptFailed(attemptId: string, stage: AnalysisStage, error: unknown): Promise<void> {
    const updatedAttempt = await this.attemptRepository.updateById(attemptId, {
      $set: {
        status: ATTEMPT_STATUS.FAILED,
        'analysisMeta.finishedAt': new Date(),
        'analysisMeta.currentStage': stage,
        'analysisMeta.failedStage': stage,
        'analysisMeta.error': this._formatError(error)
      }
    })

    if (updatedAttempt) {
      if (updatedAttempt.mode === SPEAKING_SESSION_MODE.PRACTICE) {
        this.socketService.emit(updatedAttempt.userId.toString(), SOCKET_EVENTS.ATTEMPT_UPDATED, {
          attemptId,
          forecastQuestionId: updatedAttempt.forecastQuestionId.toString(),
          status: updatedAttempt.status
        })
      }

      if (updatedAttempt.mode === SPEAKING_SESSION_MODE.MOCK && updatedAttempt.speakingSessionId) {
        const sessionId = updatedAttempt.speakingSessionId.toString()
        await this.speakingSessionService.refreshSessionStatus(sessionId)
        await this.speakingSessionService.checkAndRefund(sessionId)

        this.socketService.emit(updatedAttempt.userId.toString(), SOCKET_EVENTS.MOCK_TEST_UPDATED, {
          speakingSessionId: sessionId,
          status: SESSION_STATUS.FAILED
        })
      } else if (updatedAttempt.mode === SPEAKING_SESSION_MODE.PRACTICE) {
        await this.checkAndRefundAttempt(updatedAttempt)
      }
    }
  }

  private async checkAndRefundAttempt(attempt: Entity<AttemptType>): Promise<void> {
    if (attempt.retryCount != null && attempt.retryCount >= MAX_RETRY && !attempt.refundedAt) {
      await this.refundAttempt(attempt)
    }
  }

  private async refundAttempt(attempt: Entity<AttemptType>) {
    const pointsToRefund = calculateCreditCost(attempt.mode, attempt.part)

    await this.transactionRunner.run(async () => {
      const updated = await this.attemptRepository.updateOne(
        { _id: attempt.id, refundedAt: null },
        { $set: { refundedAt: new Date() } }
      )

      if (!updated) {
        return
      }

      const account = await this.accountService.addBalance(attempt.userId.toString(), pointsToRefund)

      await this.creditLogService.create({
        userId: attempt.userId.toString(),
        type: CREDIT_LOG_TYPE.PLUS,
        amount: pointsToRefund,
        description: `Hoàn tiền luyện tập Speaking Part ${attempt.part} (lỗi hệ thống)`,
        descriptionKey: 'credit_log.practice_refund',
        descriptionMetadata: {
          attemptId: attempt.id,
          part: attempt.part
        },
        refType: CREDIT_LOG_REF_TYPE.REFUND,
        refId: attempt.id,
        balanceBefore: account.balance - pointsToRefund,
        balanceAfter: account.balance
      })
    })
  }

  private _formatError(error: unknown): string {
    if (error instanceof Error) return error.message
    if (typeof error === 'string') return error
    return 'Unknown speaking analysis error'
  }
}
