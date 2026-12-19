import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { logger } from '~/core/logging/logger'
import { AUDIO_GATE_DECISION, AUDIO_GATE_LIMITS, AUDIO_GATE_REJECT_REASON } from './assessment.constants'
import { AudioQualityGateService } from './audio-quality-gate.service'
import { AudioUnreadableError, type IAudioAnalysisProvider } from './ports/audio-analysis.provider.interface'

describe('AudioQualityGateService', () => {
  const originalEnabled = env.AUDIO_GATE.ENABLED

  beforeEach(() => {
    env.AUDIO_GATE.ENABLED = true
    vi.restoreAllMocks()
  })

  afterEach(() => {
    env.AUDIO_GATE.ENABLED = originalEnabled
  })

  const makeProvider = (measureSpeech: IAudioAnalysisProvider['measureSpeech']): IAudioAnalysisProvider => ({
    measureSpeech,
    extractAudioFeatures: vi.fn()
  })

  it('passes when speechSeconds meets or exceeds AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => logger)
    const service = new AudioQualityGateService(
      makeProvider(async () => ({
        speechSeconds: AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS,
        totalSeconds: 2.0,
        durationMs: 35
      }))
    )

    const result = await service.check({ audioUrl: 'https://r2.example/a.wav', fileId: 'file-1' })

    expect(result).toEqual({
      decision: AUDIO_GATE_DECISION.PASS,
      bypassed: false,
      speechSeconds: AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS,
      totalSeconds: 2.0,
      durationMs: 35
    })
    expect(infoSpy).toHaveBeenCalledWith(
      '[audio-gate] passed audio',
      expect.objectContaining({
        fileId: 'file-1',
        decision: AUDIO_GATE_DECISION.PASS,
        speechSeconds: AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS,
        totalSeconds: 2.0,
        durationMs: 35
      })
    )
  })

  it('rejects silence or noise below MIN_SPEECH_SECONDS with NO_SPEECH', async () => {
    const service = new AudioQualityGateService(
      makeProvider(async () => ({
        speechSeconds: AUDIO_GATE_LIMITS.MIN_SPEECH_SECONDS - 0.1,
        totalSeconds: 5.0,
        durationMs: 28
      }))
    )

    const result = await service.check({ audioUrl: 'https://r2.example/silent.wav', fileId: 'file-2' })

    expect(result.decision).toBe(AUDIO_GATE_DECISION.REJECT)
    expect(result.reason).toBe(AUDIO_GATE_REJECT_REASON.NO_SPEECH)
    expect(result.bypassed).toBe(false)
  })

  it('rejects AudioUnreadableError with UNREADABLE_AUDIO', async () => {
    const service = new AudioQualityGateService(
      makeProvider(async () => {
        throw new AudioUnreadableError('corrupt')
      })
    )

    const result = await service.check({ audioUrl: 'https://r2.example/bad.wav', fileId: 'file-3' })

    expect(result).toEqual({
      decision: AUDIO_GATE_DECISION.REJECT,
      reason: AUDIO_GATE_REJECT_REASON.UNREADABLE_AUDIO,
      bypassed: false
    })
  })

  it.each([
    ['timeout', new Error('Request timed out')],
    ['open circuit', new Error('BrokenCircuitError')],
    ['401 auth failure', new Error('Invalid token')],
    ['503 overload', new Error('Too many concurrent requests')],
    ['malformed response', new Error('Unexpected analyzer response shape')]
  ])('fails open and logs gateBypassed on %s', async (_label, failure) => {
    const warnSpy = vi.spyOn(logger, 'warn').mockImplementation(() => logger)
    const service = new AudioQualityGateService(
      makeProvider(async () => {
        throw failure
      })
    )

    const result = await service.check({ audioUrl: 'https://r2.example/a.wav', fileId: 'file-4' })

    expect(result).toEqual({
      decision: AUDIO_GATE_DECISION.PASS,
      bypassed: true
    })
    expect(warnSpy).toHaveBeenCalledWith(
      '[audio-gate] bypassed due to analyzer failure',
      expect.objectContaining({
        fileId: 'file-4',
        gateBypassed: true
      })
    )
  })

  it('skips provider call when AUDIO_GATE_ENABLED is false', async () => {
    env.AUDIO_GATE.ENABLED = false
    const measureSpeech = vi.fn()
    const service = new AudioQualityGateService(makeProvider(measureSpeech))

    const result = await service.check({ audioUrl: 'https://r2.example/a.wav', fileId: 'file-5' })

    expect(result).toEqual({ decision: AUDIO_GATE_DECISION.PASS, bypassed: false })
    expect(measureSpeech).not.toHaveBeenCalled()
  })
})
