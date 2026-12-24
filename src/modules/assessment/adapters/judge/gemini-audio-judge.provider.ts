import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import type { JudgeTokenUsage } from '../../analysis/attempt-analysis.model'
import { ASSESSMENT_RESILIENCE, GEMINI_JUDGE_LIMITS, JUDGE_PROVIDER } from '../../assessment.constants'
import type { IJudgeProvider, JudgeRawResult, JudgeRequest } from './judge.provider.interface'

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models'

export class GeminiHttpError extends Error {
  public readonly status: number
  public readonly statusCode: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'GeminiHttpError'
    this.status = status
    this.statusCode = status
  }
}

type GeminiPromptTokenDetail = {
  modality?: string
  tokenCount?: number
}

type GeminiApiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>
    }
  }>
  usageMetadata?: {
    promptTokenCount?: number
    candidatesTokenCount?: number
    thoughtsTokenCount?: number
    cachedContentTokenCount?: number
    promptTokensDetails?: GeminiPromptTokenDetail[]
  }
}

const parseUsageMetadata = (usage: GeminiApiResponse['usageMetadata']): JudgeTokenUsage | undefined => {
  if (!usage) return undefined
  const details = Array.isArray(usage.promptTokensDetails) ? usage.promptTokensDetails : []
  let audioTokens = 0
  let textTokens = 0
  for (const detail of details) {
    const count = typeof detail.tokenCount === 'number' && Number.isFinite(detail.tokenCount) ? detail.tokenCount : 0
    if (detail.modality === 'AUDIO') audioTokens += count
    else textTokens += count
  }
  if (details.length === 0 && typeof usage.promptTokenCount === 'number') {
    textTokens = usage.promptTokenCount
  }

  return {
    audioTokens,
    textTokens,
    cachedTokens: typeof usage.cachedContentTokenCount === 'number' ? usage.cachedContentTokenCount : 0,
    outputTokens: typeof usage.candidatesTokenCount === 'number' ? usage.candidatesTokenCount : 0,
    thoughtsTokens: typeof usage.thoughtsTokenCount === 'number' ? usage.thoughtsTokenCount : 0
  }
}

@singleton()
export class GeminiAudioJudgeProvider implements IJudgeProvider {
  public readonly providerName = JUDGE_PROVIDER.GEMINI
  public readonly supportsAudio = true

  private readonly resilience: ResilienceClient

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.resilience = resilienceRegistry.getOrCreate(ASSESSMENT_RESILIENCE.GEMINI_JUDGE, {
      timeoutMs: env.GEMINI.TIMEOUT_MS,
      failureThreshold: GEMINI_JUDGE_LIMITS.CIRCUIT_FAILURE_THRESHOLD,
      halfOpenAfterMs: GEMINI_JUDGE_LIMITS.CIRCUIT_HALF_OPEN_AFTER_MS
    })
  }

  public get model(): string {
    return env.GEMINI.MODEL
  }

  public async evaluate(request: JudgeRequest): Promise<JudgeRawResult> {
    const model = this.model
    const apiKey = env.GEMINI.API_KEY
    const thinkingLevel = env.GEMINI.THINKING_LEVEL
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`
    const parts: Array<Record<string, unknown>> = []
    if (request.audio) {
      parts.push({
        inlineData: {
          mimeType: request.audio.mimeType,
          data: request.audio.buffer.toString('base64')
        }
      })
    }
    parts.push({ text: request.prompt })

    const generationConfig: Record<string, unknown> = {
      temperature: GEMINI_JUDGE_LIMITS.TEMPERATURE,
      responseMimeType: 'application/json',
      maxOutputTokens: GEMINI_JUDGE_LIMITS.MAX_OUTPUT_TOKENS
    }
    if (/gemini-[3-9]/i.test(model) && thinkingLevel) {
      generationConfig.thinkingConfig = { thinkingLevel: thinkingLevel.toUpperCase() }
    }

    const payload = JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig
    })

    const data = await this.resilience.execute(async ({ signal }) => {
      const response = await globalThis.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: payload,
        signal
      })

      if (!response.ok) {
        const bodyText = await response.text().catch(() => '')
        const summary = bodyText.slice(0, 300) || response.statusText
        throw new GeminiHttpError(`Gemini API error (${response.status}): ${summary}`, response.status)
      }

      return (await response.json()) as GeminiApiResponse
    })

    const rawText =
      data.candidates?.[0]?.content?.parts
        ?.map((part) => part.text ?? '')
        .join('')
        .trim() || '{}'

    return {
      rawText,
      provider: this.providerName,
      model,
      tokenUsage: parseUsageMetadata(data.usageMetadata)
    }
  }
}
