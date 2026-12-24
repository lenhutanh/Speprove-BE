import { container } from 'tsyringe'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { SCORING_FAILURE, STAGE } from '../../assessment.constants'
import { classifyFailure } from '../../pipeline/classify-failure.util'
import { GeminiAudioJudgeProvider, GeminiHttpError } from './gemini-audio-judge.provider'

describe('GeminiAudioJudgeProvider', () => {
  const originalGemini = { ...env.GEMINI }
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    env.GEMINI.API_KEY = 'secret-test-key'
    env.GEMINI.MODEL = 'gemini-3.5-flash-lite'
    env.GEMINI.THINKING_LEVEL = 'LOW'
    env.GEMINI.TIMEOUT_MS = 10_000
  })

  afterEach(() => {
    Object.assign(env.GEMINI, originalGemini)
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('resolves cleanly through tsyringe DI container', () => {
    const child = container.createChildContainer()
    const resolved = child.resolve(GeminiAudioJudgeProvider)
    expect(resolved).toBeInstanceOf(GeminiAudioJudgeProvider)
    expect(resolved.supportsAudio).toBe(true)
    expect(resolved.model).toBe('gemini-3.5-flash-lite')
  })

  it('sends API key in x-goog-api-key header, embeds audio inlineData, sets thinkingLevel, and parses usageMetadata', async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"fluency":{"band":7}}' }] } }],
          usageMetadata: {
            promptTokenCount: 2246,
            candidatesTokenCount: 685,
            thoughtsTokenCount: 0,
            cachedContentTokenCount: 100,
            promptTokensDetails: [
              { modality: 'TEXT', tokenCount: 1817 },
              { modality: 'AUDIO', tokenCount: 429 }
            ]
          }
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    )
    globalThis.fetch = fetchFn as unknown as typeof fetch

    const provider = new GeminiAudioJudgeProvider(new ResilienceRegistry())

    const result = await provider.evaluate({
      prompt: 'Evaluate this answer',
      audio: { buffer: Buffer.from('fake-audio'), mimeType: 'audio/webm' }
    })

    expect(fetchFn).toHaveBeenCalledTimes(1)
    const [calledUrl, init] = fetchFn.mock.calls[0]
    expect(String(calledUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'
    )
    expect(String(calledUrl)).not.toContain('secret-test-key')
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('secret-test-key')

    const sentBody = JSON.parse(String(init?.body))
    expect(sentBody.contents[0].parts[0]).toEqual({
      inlineData: { mimeType: 'audio/webm', data: Buffer.from('fake-audio').toString('base64') }
    })
    expect(sentBody.generationConfig.temperature).toBe(0)
    expect(sentBody.generationConfig.responseMimeType).toBe('application/json')
    expect(sentBody.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'LOW' })

    expect(result).toEqual({
      rawText: '{"fluency":{"band":7}}',
      provider: 'gemini',
      model: 'gemini-3.5-flash-lite',
      tokenUsage: {
        audioTokens: 429,
        textTokens: 1817,
        cachedTokens: 100,
        outputTokens: 685,
        thoughtsTokens: 0
      }
    })
  })

  it.each([
    [503, SCORING_FAILURE.PROVIDER_UNAVAILABLE],
    [429, SCORING_FAILURE.PROVIDER_RATE_LIMITED],
    [401, SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA],
    [403, SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA],
    [400, SCORING_FAILURE.PROVIDER_REJECTED]
  ])('throws GeminiHttpError on HTTP %s classified as %s', async (status, expectedCode) => {
    const fetchFn = vi.fn().mockResolvedValue(new Response('error body', { status }))
    globalThis.fetch = fetchFn as unknown as typeof fetch

    const provider = new GeminiAudioJudgeProvider(new ResilienceRegistry())

    let caught: unknown
    try {
      await provider.evaluate({ prompt: 'test' })
    } catch (error) {
      caught = error
    }

    expect(caught).toBeInstanceOf(GeminiHttpError)
    expect(classifyFailure(caught, STAGE.JUDGE)).toBe(expectedCode)
  })
})
