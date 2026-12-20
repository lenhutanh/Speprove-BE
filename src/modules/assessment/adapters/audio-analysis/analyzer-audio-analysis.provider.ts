import { randomUUID } from 'node:crypto'
import { StatusCodes } from 'http-status-codes'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { logger } from '~/core/logging/logger'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import {
  ASSESSMENT_RESILIENCE,
  AUDIO_GATE_LIMITS,
  GOP_PRONUNCIATION_LIMITS,
  PRONUNCIATION_ACCENT,
  PRONUNCIATION_EDIT_OP,
  type PronunciationAccent,
  type PronunciationEditOp
} from '../../assessment.constants'
import { SPEECH_FEATURE_LIMITS } from '../../features/speech-features.constants'
import {
  AudioUnreadableError,
  type AssessPronunciationInput,
  type AudioFeaturesMeasure,
  type ExtractAudioFeaturesInput,
  type IAudioAnalysisProvider,
  type MeasureSpeechInput,
  type PronunciationMeasure,
  type PronunciationPhoneMeasure,
  type PronunciationWordMeasure,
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

const isString = (value: unknown): value is string => typeof value === 'string'

const VALID_ACCENTS = new Set<string>(Object.values(PRONUNCIATION_ACCENT))
const VALID_EDIT_OPS = new Set<string>(Object.values(PRONUNCIATION_EDIT_OP))

const isPronunciationAccent = (value: unknown): value is PronunciationAccent =>
  isString(value) && VALID_ACCENTS.has(value)

const isPronunciationEditOp = (value: unknown): value is PronunciationEditOp =>
  isString(value) && VALID_EDIT_OPS.has(value)

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parsePronunciationPhone = (raw: unknown): PronunciationPhoneMeasure | null => {
  if (!isRecord(raw)) return null
  if (
    !isString(raw.symbol) ||
    !isString(raw.expectedIpa) ||
    !isString(raw.spokenIpa) ||
    !isFiniteNumber(raw.gop) ||
    !isPronunciationEditOp(raw.editOp) ||
    typeof raw.isVowel !== 'boolean' ||
    !isFiniteNumber(raw.offset) ||
    !isFiniteNumber(raw.duration)
  ) {
    return null
  }
  return {
    symbol: raw.symbol,
    expectedIpa: raw.expectedIpa,
    spokenIpa: raw.spokenIpa,
    gop: raw.gop,
    editOp: raw.editOp,
    isVowel: raw.isVowel,
    offset: raw.offset,
    duration: raw.duration
  }
}

const parsePronunciationWord = (raw: unknown): PronunciationWordMeasure | null => {
  if (!isRecord(raw) || !Array.isArray(raw.phonemes)) return null
  if (
    !isFiniteNumber(raw.wordIndex) ||
    !isString(raw.word) ||
    !isFiniteNumber(raw.offset) ||
    !isFiniteNumber(raw.duration) ||
    !isFiniteNumber(raw.gopMean) ||
    !isString(raw.expectedIpa) ||
    !isString(raw.spokenIpa) ||
    !isPronunciationEditOp(raw.editOp)
  ) {
    return null
  }
  const phonemes: PronunciationPhoneMeasure[] = []
  for (const rawPhone of raw.phonemes) {
    const phone = parsePronunciationPhone(rawPhone)
    if (!phone) return null
    phonemes.push(phone)
  }
  return {
    wordIndex: raw.wordIndex,
    word: raw.word,
    offset: raw.offset,
    duration: raw.duration,
    gopMean: raw.gopMean,
    expectedIpa: raw.expectedIpa,
    spokenIpa: raw.spokenIpa,
    editOp: raw.editOp,
    phonemes
  }
}

const createStreamingMultipart = (
  prefix: Uint8Array,
  audioStream: ReadableStream<Uint8Array>,
  suffix: Uint8Array
): ReadableStream<Uint8Array> => {
  const reader = audioStream.getReader()
  let stage: 'prefix' | 'audio' | 'suffix' | 'done' = 'prefix'

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (stage === 'prefix') {
        controller.enqueue(prefix)
        stage = 'audio'
        return
      }
      if (stage === 'audio') {
        const { done, value } = await reader.read()
        if (done) {
          reader.releaseLock()
          stage = 'suffix'
          controller.enqueue(suffix)
          stage = 'done'
          controller.close()
          return
        }
        controller.enqueue(value)
        return
      }
      if (stage === 'suffix') {
        controller.enqueue(suffix)
        stage = 'done'
        controller.close()
      }
    },
    async cancel(reason) {
      await reader.cancel(reason)
      reader.releaseLock()
    }
  })
}

const concatBytes = (parts: Uint8Array[]): Uint8Array<ArrayBuffer> => {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0)
  const combined = new Uint8Array(new ArrayBuffer(total))
  let offset = 0
  for (const part of parts) {
    combined.set(part, offset)
    offset += part.byteLength
  }
  return combined
}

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
  private readonly pronunciationResilience: ResilienceClient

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
    this.pronunciationResilience = resilienceRegistry.getOrCreate(ASSESSMENT_RESILIENCE.ANALYZER_PRONUNCIATION, {
      timeoutMs: GOP_PRONUNCIATION_LIMITS.REQUEST_TIMEOUT_MS,
      failureThreshold: GOP_PRONUNCIATION_LIMITS.CIRCUIT_FAILURE_THRESHOLD,
      halfOpenAfterMs: GOP_PRONUNCIATION_LIMITS.CIRCUIT_HALF_OPEN_AFTER_MS,
      bulkhead: {
        limit: GOP_PRONUNCIATION_LIMITS.MAX_CONCURRENT_CALLS,
        queue: GOP_PRONUNCIATION_LIMITS.BULKHEAD_QUEUE_SIZE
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

  public async assessPronunciation(input: AssessPronunciationInput): Promise<PronunciationMeasure> {
    const body = await this.postPronunciationMultipart(input)
    if (
      !isString(body.modelName) ||
      !body.modelName.trim() ||
      !isPronunciationAccent(body.accentMatched) ||
      !isFiniteNumber(body.audioDuration) ||
      !isFiniteNumber(body.speechDuration) ||
      !isFiniteNumber(body.gopMean) ||
      !isFiniteNumber(body.gopStd) ||
      !isNullableFiniteNumber(body.npviVowel) ||
      !Array.isArray(body.words) ||
      !isFiniteNumber(body.durationMs)
    ) {
      throw new AnalyzerHttpError('Unexpected pronunciation analyzer response shape', StatusCodes.BAD_GATEWAY)
    }

    const words: PronunciationWordMeasure[] = []
    for (const rawWord of body.words) {
      const word = parsePronunciationWord(rawWord)
      if (!word) {
        throw new AnalyzerHttpError('Unexpected pronunciation word shape', StatusCodes.BAD_GATEWAY)
      }
      words.push(word)
    }

    return {
      modelName: body.modelName,
      accentMatched: body.accentMatched,
      audioDuration: body.audioDuration,
      speechDuration: body.speechDuration,
      gopMean: body.gopMean,
      gopStd: body.gopStd,
      npviVowel: body.npviVowel,
      words,
      durationMs: body.durationMs
    }
  }

  private async postPronunciationMultipart(input: AssessPronunciationInput): Promise<Record<string, unknown>> {
    const baseUrl = env.AUDIO_GATE.ANALYZER_URL
    if (!baseUrl) {
      throw new AnalyzerHttpError(
        'ANALYZER_URL is not configured',
        StatusCodes.SERVICE_UNAVAILABLE,
        ANALYZER_ERROR_CODES.SERVICE_UNAVAILABLE
      )
    }

    const token = this.signer.sign(ANALYZER_JWT.SCOPE_PRONUNCIATION)
    const boundary = `----speprove-${randomUUID()}`
    const encoder = new TextEncoder()
    const prefix = encoder.encode(
      `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="referenceText"\r\n\r\n` +
        `${input.referenceText}\r\n` +
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="audio"; filename="audio.bin"\r\n` +
        `Content-Type: ${ANALYZER_HEADERS.CONTENT_TYPE_OCTET}\r\n\r\n`
    )
    const suffix = encoder.encode(`\r\n--${boundary}--\r\n`)

    return await this.pronunciationResilience.execute(async ({ signal }) => {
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
        'Content-Type': `multipart/form-data; boundary=${boundary}`
      }
      if (input.requestId) {
        headers[ANALYZER_HEADERS.REQUEST_ID] = input.requestId
      }

      let init: StreamingRequestInit
      if (contentLength !== null) {
        headers['Content-Length'] = String(prefix.byteLength + contentLength + suffix.byteLength)
        init = {
          method: 'POST',
          headers,
          body: createStreamingMultipart(prefix, download.body, suffix),
          duplex: 'half',
          signal
        }
      } else {
        const audioBuffer = await readBoundedBuffer(download.body, AUDIO_GATE_LIMITS.MAX_AUDIO_BYTES)
        const combined = concatBytes([prefix, audioBuffer, suffix])
        headers['Content-Length'] = String(combined.byteLength)
        init = {
          method: 'POST',
          headers,
          body: combined,
          signal
        }
      }

      const response = await fetch(`${baseUrl}${ANALYZER_ROUTES.PRONUNCIATION}`, init)
      return await this.parseResponse(response, input.fileId, ANALYZER_ROUTES.PRONUNCIATION)
    })
  }

  private async parseResponse(response: Response, fileId: string, route: string): Promise<Record<string, unknown>> {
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
    if (errorCode === ANALYZER_ERROR_CODES.VALIDATION_FAILED || errorCode === ANALYZER_ERROR_CODES.PAYLOAD_TOO_LARGE) {
      logger.error('[analyzer] invalid call rejected by analyzer', {
        fileId,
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
      return await this.parseResponse(response, input.fileId, route)
    })
  }
}
