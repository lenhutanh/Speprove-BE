import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { AudioUnreadableError } from '../../ports/audio-analysis.provider.interface'
import { ANALYZER_ERROR_CODES, ANALYZER_HEADERS, ANALYZER_JWT } from './analyzer.constants'
import { AnalyzerAudioAnalysisProvider, AnalyzerHttpError } from './analyzer-audio-analysis.provider'
import { AnalyzerTokenSigner } from './analyzer-token.signer'

const makeStream = (bytes: Uint8Array): ReadableStream<Uint8Array> =>
  new ReadableStream({
    start(controller) {
      controller.enqueue(bytes)
      controller.close()
    }
  })

describe('AnalyzerAudioAnalysisProvider', () => {
  const originalUrl = env.AUDIO_GATE.ANALYZER_URL
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    env.AUDIO_GATE.ANALYZER_URL = 'http://analyzer.internal:8000'
  })

  afterEach(() => {
    env.AUDIO_GATE.ANALYZER_URL = originalUrl
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  const makeProvider = () => {
    const signer = { sign: vi.fn().mockReturnValue('signed-es256-jwt') } as unknown as AnalyzerTokenSigner
    const registry = new ResilienceRegistry()
    return { provider: new AnalyzerAudioAnalysisProvider(signer, registry), signer }
  }

  it('streams audio with duplex half when Content-Length is known and returns measurements', async () => {
    const { provider, signer } = makeProvider()
    const payload = new Uint8Array([1, 2, 3, 4])
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(makeStream(payload), {
          status: 200,
          headers: { 'content-length': String(payload.byteLength) }
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ speechSeconds: 2.5, totalSeconds: 4.0, durationMs: 32 }), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const result = await provider.measureSpeech({
      audioUrl: 'https://r2.example/audio.wav?sig=secret',
      fileId: 'file-1',
      requestId: 'req-12345678'
    })

    expect(result).toEqual({ speechSeconds: 2.5, totalSeconds: 4.0, durationMs: 32 })
    expect(signer.sign).toHaveBeenCalledWith(ANALYZER_JWT.SCOPE_VAD)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit & { duplex?: string }]
    expect(url).toBe('http://analyzer.internal:8000/v1/vad')
    expect(init.duplex).toBe('half')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer signed-es256-jwt')
    expect((init.headers as Record<string, string>)[ANALYZER_HEADERS.REQUEST_ID]).toBe('req-12345678')
  })

  it('falls back to bounded buffer when storage omits Content-Length', async () => {
    const { provider } = makeProvider()
    const payload = new Uint8Array([9, 8, 7])
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(makeStream(payload), { status: 200 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ speechSeconds: 1.0, totalSeconds: 1.5, durationMs: 20 }), { status: 200 })
      )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    const result = await provider.measureSpeech({
      audioUrl: 'https://r2.example/chunked.wav',
      fileId: 'file-2'
    })

    expect(result.speechSeconds).toBe(1.0)
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit & { duplex?: string }]
    expect(init.duplex).toBeUndefined()
    expect(init.body).toBeInstanceOf(Uint8Array)
  })

  it('maps AUD_001 to AudioUnreadableError', async () => {
    const { provider } = makeProvider()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(makeStream(new Uint8Array([1])), { status: 200, headers: { 'content-length': '1' } })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Audio cannot be read',
            errorCode: ANALYZER_ERROR_CODES.UNREADABLE_AUDIO,
            requestId: 'req-1'
          }),
          { status: 422 }
        )
      )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    await expect(
      provider.measureSpeech({ audioUrl: 'https://r2.example/bad.wav', fileId: 'file-3' })
    ).rejects.toBeInstanceOf(AudioUnreadableError)
  })

  it('maps 503 overload with Retry-After and AUD_002 to AnalyzerHttpError for fail-open', async () => {
    const { provider } = makeProvider()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(makeStream(new Uint8Array([1])), { status: 200, headers: { 'content-length': '1' } })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: 'Too many concurrent requests',
            errorCode: ANALYZER_ERROR_CODES.SERVICE_UNAVAILABLE,
            requestId: 'req-2'
          }),
          { status: 503, headers: { 'retry-after': '1' } }
        )
      )
    globalThis.fetch = fetchMock as unknown as typeof fetch

    await expect(
      provider.measureSpeech({ audioUrl: 'https://r2.example/a.wav', fileId: 'file-4' })
    ).rejects.toMatchObject({
      name: AnalyzerHttpError.name,
      statusCode: 503,
      errorCode: ANALYZER_ERROR_CODES.SERVICE_UNAVAILABLE,
      retryAfter: '1'
    })
  })
})
