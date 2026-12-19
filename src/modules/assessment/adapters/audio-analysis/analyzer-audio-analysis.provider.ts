import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { logger } from '~/core/logging/logger'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { ASSESSMENT_RESILIENCE, AUDIO_GATE_LIMITS } from '../../assessment.constants'
import { SPEECH_FEATURE_LIMITS } from '../../features/speech-features.constants'
import {
  AudioUnreadableError,
  type AudioFeaturesMeasure,
  type ExtractAudioFeaturesInput,
  type IAudioAnalysisProvider,
  type MeasureSpeechInput,
  type SpeechMeasure
} from '../../ports/audio-analysis.provider.interface'
import { ANALYZER_ERROR_CODES, ANALYZER_HEADERS, ANALYZER_JWT, ANALYZER_ROUTES } from './analyzer.constants'
import { AnalyzerTokenSigner } from './analyzer-token.signer'

export class AnalyzerHttpError extends Error {
  public readonly status: number
  public readonly statusCode: number
  public readonly errorCode?: string
  public readonly retryAfter?: string

  constructor(message: string, statusCode: number, errorCode?: string, retryAfter?: string) {
    super(message)
    this.name = 'AnalyzerHttpError'
    this.status = statusCode
    this.statusCode = statusCode
    this.errorCode = errorCode
    this.retryAfter = retryAfter
  }
}

interface AnalyzerErrorBody {
  success?: boolean
  message?: string
  errorCode?: string
  requestId?: string
}

interface StreamingRequestInit extends RequestInit {
  duplex?: 'half'
}

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

const isNullableFiniteNumber = (value: unknown): value is number | null => value === null || isFiniteNumber(value)

const parseContentLength = (headers: Headers): number | null => {
  const raw = headers.get('content-length')
  if (!raw) return null
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null
}

const readBoundedBuffer = async (
  stream: ReadableStream<Uint8Array>,
  maxBytes: number
): Promise<Uint8Array<ArrayBuffer>> => {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw new AnalyzerHttpError(
          'Downloaded audio exceeds maximum size',
          StatusCodes.REQUEST_TOO_LONG,
          ANALYZER_ERROR_CODES.PAYLOAD_TOO_LARGE
        )
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const combined = new Uint8Array(new ArrayBuffer(total))
  let offset = 0
  for (const chunk of chunks) {
    combined.set(chunk, offset)
    offset += chunk.byteLength
  }
  return combined
}

@singleton()
export class AnalyzerAudioAnalysisProvider implements IAudioAnalysisProvider {
  private readonly vadResilience: ResilienceClient
  private readonly featuresResilience: ResilienceClient

  constructor(
    private readonly signer: AnalyzerTokenSigner,
    resilienceRegistry: ResilienceRegistry
  ) {
    this.vadResilience = resilienceRegistry.getOrCreate(ASSESSMENT_RESILIENCE.ANALYZER, {
      timeoutMs: AUDIO_GATE_LIMITS.REQUEST_TIMEOUT_MS,
      failureThreshold: AUDIO_GATE_LIMITS.CIRCUIT_FAILURE_THRESHOLD,
      halfOpenAfterMs: AUDIO_GATE_LIMITS.CIRCUIT_HALF_OPEN_AFTER_MS,
      bulkhead: {
        limit: AUDIO_GATE_LIMITS.MAX_CONCURRENT_CALLS,
        queue: AUDIO_GATE_LIMITS.BULKHEAD_QUEUE_SIZE
      }
    })
    this.featuresResilience = resilienceRegistry.getOrCreate(ASSESSMENT_RESILIENCE.ANALYZER_FEATURES, {
      timeoutMs: SPEECH_FEATURE_LIMITS.REQUEST_TIMEOUT_MS,
      failureThreshold: SPEECH_FEATURE_LIMITS.CIRCUIT_FAILURE_THRESHOLD,
      halfOpenAfterMs: SPEECH_FEATURE_LIMITS.CIRCUIT_HALF_OPEN_AFTER_MS,
      bulkhead: {
        limit: SPEECH_FEATURE_LIMITS.MAX_CONCURRENT_CALLS,
        queue: SPEECH_FEATURE_LIMITS.BULKHEAD_QUEUE_SIZE
      }
    })
  }

  public async measureSpeech(input: MeasureSpeechInput): Promise<SpeechMeasure> {
    const body = await this.postAudioStream(input, ANALYZER_ROUTES.VAD, ANALYZER_JWT.SCOPE_VAD, this.vadResilience)
    if (!isFiniteNumber(body.speechSeconds) || !isFiniteNumber(body.totalSeconds) || !isFiniteNumber(body.durationMs)) {
      throw new AnalyzerHttpError('Unexpected analyzer response shape', StatusCodes.BAD_GATEWAY)
    }
    return {
      speechSeconds: body.speechSeconds,
      totalSeconds: body.totalSeconds,
      durationMs: body.durationMs
    }
  }

  public async extractAudioFeatures(input: ExtractAudioFeaturesInput): Promise<AudioFeaturesMeasure> {
    const body = await this.postAudioStream(
      input,
      ANALYZER_ROUTES.SPEECH_FEATURES,
      ANALYZER_JWT.SCOPE_SPEECH_FEATURES,
      this.featuresResilience
    )
    if (
      !isFiniteNumber(body.speechSeconds) ||
      !isFiniteNumber(body.totalSeconds) ||
      !isFiniteNumber(body.speechRatio) ||
      !isNullableFiniteNumber(body.snrDb) ||
      !isFiniteNumber(body.clippingRatio) ||
      !isFiniteNumber(body.voicedRatio) ||
      !isNullableFiniteNumber(body.f0MeanHz) ||
      !isNullableFiniteNumber(body.f0SdSemitones) ||
      !isNullableFiniteNumber(body.f0RangeSemitones) ||
      !isNullableFiniteNumber(body.intensitySdDb) ||
      !isNullableFiniteNumber(body.intensityRangeDb) ||
      !isFiniteNumber(body.durationMs)
    ) {
      throw new AnalyzerHttpError('Unexpected speech-features analyzer response shape', StatusCodes.BAD_GATEWAY)
    }
    return {
      speechSeconds: body.speechSeconds,
      totalSeconds: body.totalSeconds,
      speechRatio: body.speechRatio,
      snrDb: body.snrDb,
      clippingRatio: body.clippingRatio,
      voicedRatio: body.voicedRatio,
      f0MeanHz: body.f0MeanHz,
      f0SdSemitones: body.f0SdSemitones,
      f0RangeSemitones: body.f0RangeSemitones,
      intensitySdDb: body.intensitySdDb,
      intensityRangeDb: body.intensityRangeDb,
      durationMs: body.durationMs
    }
  }

  private async postAudioStream(
    input: MeasureSpeechInput,
    route: string,
    scope: string,
    resilience: ResilienceClient
  ): Promise<Record<string, unknown>> {
    const baseUrl = env.AUDIO_GATE.ANALYZER_URL
    if (!baseUrl) {
      throw new AnalyzerHttpError(
        'ANALYZER_URL is not configured',
        StatusCodes.SERVICE_UNAVAILABLE,
        ANALYZER_ERROR_CODES.SERVICE_UNAVAILABLE
      )
    }

    const token = this.signer.sign(scope)

    return await resilience.execute(async ({ signal }) => {
      const download = await fetch(input.audioUrl, { method: 'GET', signal })
      if (!download.ok || !download.body) {
        throw new AnalyzerHttpError('Failed to download audio from storage', download.status)
      }

      const contentLength = parseContentLength(download.headers)
      if (contentLength !== null && contentLength > AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES) {
        await download.body.cancel()
        throw new AnalyzerHttpError(
          'Audio exceeds maximum allowed bytes',
          StatusCodes.REQUEST_TOO_LONG,
          ANALYZER_ERROR_CODES.PAYLOAD_TOO_LARGE
        )
      }

      const headers: Record<string, string> = {
        Authorization: `Bearer ${token}`,
        'Content-Type': ANALYZER_HEADERS.CONTENT_TYPE_OCTET
      }
      if (input.requestId) {
        headers[ANALYZER_HEADERS.REQUEST_ID] = input.requestId
      }

      let init: StreamingRequestInit
      if (contentLength !== null) {
        headers['Content-Length'] = String(contentLength)
        init = {
          method: 'POST',
          headers,
          body: download.body,
          duplex: 'half',
          signal
        }
      } else {
        const buffer = await readBoundedBuffer(download.body, AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES)
        headers['Content-Length'] = String(buffer.byteLength)
        init = {
          method: 'POST',
          headers,
          body: buffer,
          signal
        }
      }

      const response = await fetch(`${baseUrl}${route}`, init)
      if (response.status === StatusCodes.OK) {
        return (await response.json()) as Record<string, unknown>
      }

      let errorBody: AnalyzerErrorBody | null = null
      try {
        errorBody = (await response.json()) as AnalyzerErrorBody
      } catch {
        errorBody = null
      }

      const errorCode = errorBody?.errorCode
      if (errorCode === ANALYZER_ERROR_CODES.UNREADABLE_AUDIO) {
        throw new AudioUnreadableError(errorBody?.message)
      }
      if (
        errorCode === ANALYZER_ERROR_CODES.VALIDATION_FAILED ||
        errorCode === ANALYZER_ERROR_CODES.PAYLOAD_TOO_LARGE
      ) {
        logger.error('[analyzer] invalid call rejected by analyzer', {
          fileId: input.fileId,
          route,
          status: response.status,
          errorCode
        })
      }

      const retryAfter = response.headers.get(ANALYZER_HEADERS.RETRY_AFTER) ?? undefined
      throw new AnalyzerHttpError(
        errorBody?.message ?? `Analyzer returned status ${response.status}`,
        response.status,
        errorCode,
        retryAfter
      )
    })
  }
}
