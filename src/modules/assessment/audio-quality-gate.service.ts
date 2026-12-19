import { inject, singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { getRequestId } from '~/core/context/request-context'
import { logger } from '~/core/logging/logger'
import {
  ASSESSMENT_TOKENS,
  AUDIO_GATE_DECISION,
  AUDIO_GATE_LIMITS,
  AUDIO_GATE_REJECT_REASON,
  type AudioGateDecision,
  type AudioGateRejectReason
} from './assessment.constants'
import { AudioUnreadableError, type IAudioAnalysisProvider } from './ports/audio-analysis.provider.interface'

export interface AudioQualityGateInput {
  audioUrl: string
  fileId: string
  requestId?: string
}

export interface AudioQualityGateResult {
  decision: AudioGateDecision
  reason?: AudioGateRejectReason
  bypassed: boolean
  speechSeconds?: number
  totalSeconds?: number
  durationMs?: number
}

const stripUrlQuery = (text: string): string => text.replace(/https?:\/\/[^\s]+/g, (url) => url.split('?')[0])

const extractErrorMeta = (
  error: unknown
): { cause: string; statusCode?: number; errorCode?: string; retryAfter?: string } => {
  if (!(error instanceof Error)) {
    return { cause: stripUrlQuery(String(error)) }
  }
  const record = error as Error & { statusCode?: unknown; errorCode?: unknown; retryAfter?: unknown }
  return {
    cause: stripUrlQuery(`${error.name}: ${error.message}`),
    ...(typeof record.statusCode === 'number' ? { statusCode: record.statusCode } : {}),
    ...(typeof record.errorCode === 'string' ? { errorCode: record.errorCode } : {}),
    ...(typeof record.retryAfter === 'string' ? { retryAfter: record.retryAfter } : {})
  }
}

@singleton()
export class AudioQualityGateService {
  constructor(
    @inject(ASSESSMENT_TOKENS.IAudioAnalysisProvider) private readonly audioAnalysisProvider: IAudioAnalysisProvider
  ) {}

  public async check(input: AudioQualityGateInput): Promise<AudioQualityGateResult> {
    if (!env.AUDIO_GATE.ENABLED) {
      logger.debug('[audio-gate] skipped because AUDIO_GATE_ENABLED is false', { fileId: input.fileId })
      return { decision: AUDIO_GATE_DECISION.PASS, bypassed: false }
    }

    const startedAt = Date.now()
    try {
      const measure = await this.audioAnalysisProvider.measureSpeech({
        audioUrl: input.audioUrl,
        fileId: input.fileId,
        requestId: input.requestId ?? getRequestId()
      })
      const elapsedMs = Date.now() - startedAt

      if (measure.speechSeconds < AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS) {
        logger.info('[audio-gate] rejected audio', {
          fileId: input.fileId,
          decision: AUDIO_GATE_DECISION.REJECT,
          reason: AUDIO_GATE_REJECT_REASON.NO_SPEECH,
          speechSeconds: measure.speechSeconds,
          totalSeconds: measure.totalSeconds,
          durationMs: measure.durationMs,
          elapsedMs
        })
        return {
          decision: AUDIO_GATE_DECISION.REJECT,
          reason: AUDIO_GATE_REJECT_REASON.NO_SPEECH,
          bypassed: false,
          speechSeconds: measure.speechSeconds,
          totalSeconds: measure.totalSeconds,
          durationMs: measure.durationMs
        }
      }

      logger.info('[audio-gate] passed audio', {
        fileId: input.fileId,
        decision: AUDIO_GATE_DECISION.PASS,
        speechSeconds: measure.speechSeconds,
        totalSeconds: measure.totalSeconds,
        durationMs: measure.durationMs,
        elapsedMs
      })
      return {
        decision: AUDIO_GATE_DECISION.PASS,
        bypassed: false,
        speechSeconds: measure.speechSeconds,
        totalSeconds: measure.totalSeconds,
        durationMs: measure.durationMs
      }
    } catch (error) {
      const elapsedMs = Date.now() - startedAt
      if (error instanceof AudioUnreadableError) {
        logger.info('[audio-gate] rejected unreadable audio', {
          fileId: input.fileId,
          decision: AUDIO_GATE_DECISION.REJECT,
          reason: AUDIO_GATE_REJECT_REASON.UNREADABLE_AUDIO,
          elapsedMs
        })
        return {
          decision: AUDIO_GATE_DECISION.REJECT,
          reason: AUDIO_GATE_REJECT_REASON.UNREADABLE_AUDIO,
          bypassed: false
        }
      }

      const meta = extractErrorMeta(error)
      logger.warn('[audio-gate] bypassed due to analyzer failure', {
        fileId: input.fileId,
        decision: AUDIO_GATE_DECISION.PASS,
        gateBypassed: true,
        ...meta,
        elapsedMs
      })
      return { decision: AUDIO_GATE_DECISION.PASS, bypassed: true }
    }
  }
}
