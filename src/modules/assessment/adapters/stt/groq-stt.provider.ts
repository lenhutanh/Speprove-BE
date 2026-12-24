import { singleton } from 'tsyringe'
import Groq from 'groq-sdk'
import { env } from '~/config/env.config'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ISTTProvider, STTResult } from './stt.provider.interface'
import { logger } from '~/core/logging/logger'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { ASSESSMENT_RESILIENCE } from '../../assessment.constants'

type GroqVerboseSegment = {
  text?: string
  start?: number
  end?: number
  avg_logprob?: number
  compression_ratio?: number
  no_speech_prob?: number
  temperature?: number
}

type GroqVerboseTranscription = {
  text?: string
  duration?: number
  language?: string
  task?: string
  segments?: GroqVerboseSegment[]
}

const MIN_SEGMENT_WEIGHT_SEC = 0.1

const round3 = (value: number): number => Math.round(value * 1000) / 1000
const round4 = (value: number): number => Math.round(value * 10000) / 10000

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value))

export const summarizeGroqSegments = (
  segments: GroqVerboseSegment[] | undefined
): { avgLogprob?: number; confidence?: number; maxCompressionRatio?: number } => {
  if (!Array.isArray(segments) || segments.length === 0) return {}

  let weightedLogprobSum = 0
  let totalWeight = 0
  let maxCompression: number | undefined

  for (const segment of segments) {
    if (typeof segment.avg_logprob === 'number' && Number.isFinite(segment.avg_logprob)) {
      const hasDuration =
        typeof segment.start === 'number' &&
        typeof segment.end === 'number' &&
        Number.isFinite(segment.start) &&
        Number.isFinite(segment.end)
      const weight = hasDuration ? Math.max(segment.end! - segment.start!, MIN_SEGMENT_WEIGHT_SEC) : 1
      weightedLogprobSum += segment.avg_logprob * weight
      totalWeight += weight
    }
    if (typeof segment.compression_ratio === 'number' && Number.isFinite(segment.compression_ratio)) {
      maxCompression =
        maxCompression === undefined ? segment.compression_ratio : Math.max(maxCompression, segment.compression_ratio)
    }
  }

  const avgLogprob = totalWeight > 0 ? round4(weightedLogprobSum / totalWeight) : undefined
  const confidence = avgLogprob !== undefined ? round3(clamp01(Math.exp(avgLogprob))) : undefined
  const maxCompressionRatio = maxCompression !== undefined ? round3(maxCompression) : undefined

  return { avgLogprob, confidence, maxCompressionRatio }
}

@singleton()
export class GroqSTTProvider implements ISTTProvider {
  private readonly client: Groq
  private readonly resilience: ResilienceClient
  private readonly model: string

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.model = env.SCORING.STT_MODEL
    this.client = new Groq({
      apiKey: env.GROQ_API_KEY,
      timeout: env.AI_TIMEOUT_MS,
      maxRetries: 0
    })
    this.resilience = resilienceRegistry.getOrCreate(ASSESSMENT_RESILIENCE.STT, { timeoutMs: env.AI_TIMEOUT_MS })
  }

  public async transcribe(audioUrl: string, question?: string): Promise<STTResult> {
    try {
      if (!audioUrl) throw new AppError(ERROR_CODES.NOT_FOUND, 'Audio file not found')

      const whisperPrompt = question
        ? `${question}. Um, uh, I think... you know, I believe... like, it is really...`
        : `Um, uh, I think... I think it is, uh, important. Like, you know, it is... it is really good.`

      const response = (await this.resilience.execute(({ signal }) =>
        this.client.audio.transcriptions.create(
          {
            url: audioUrl,
            language: 'en',
            model: this.model,
            response_format: 'verbose_json',
            temperature: 0,
            prompt: whisperPrompt
          },
          { signal }
        )
      )) as GroqVerboseTranscription

      const summary = summarizeGroqSegments(response.segments)

      return {
        transcript: response.text ?? '',
        duration: response.duration || 0,
        provider: {
          name: 'groq',
          model: this.model
        },
        confidence: summary.confidence,
        avgLogprob: summary.avgLogprob,
        maxCompressionRatio: summary.maxCompressionRatio,
        segments: Array.isArray(response.segments)
          ? response.segments.map((segment, index) => ({
              index,
              text: String(segment.text ?? ''),
              startTime: typeof segment.start === 'number' ? segment.start : undefined,
              endTime: typeof segment.end === 'number' ? segment.end : undefined,
              metadata: {
                avgLogprob: segment.avg_logprob,
                compressionRatio: segment.compression_ratio,
                noSpeechProb: segment.no_speech_prob,
                temperature: segment.temperature
              }
            }))
          : [],
        metadata: {
          language: response.language,
          task: response.task,
          model: this.model
        }
      }
    } catch (error) {
      logger.error('Groq STT Error:', error)
      throw error
    }
  }
}
