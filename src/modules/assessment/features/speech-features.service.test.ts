import { afterEach, describe, expect, it, vi } from 'vitest'
import { logger } from '~/core/logging/logger'
import {
  AudioUnreadableError,
  type AudioFeaturesMeasure,
  type IAudioAnalysisProvider
} from '../ports/audio-analysis.provider.interface'
import { FEATURE_VERSION, SPEECH_QUALITY_FLAG } from './speech-features.constants'
import { SpeechFeaturesService } from './speech-features.service'

const makeMeasure = (overrides: Partial<AudioFeaturesMeasure> = {}): AudioFeaturesMeasure => ({
  speechSeconds: 15.2,
  totalSeconds: 18.0,
  speechRatio: 0.844,
  snrDb: 18.5,
  clippingRatio: 0.0005,
  voicedRatio: 0.68,
  f0MeanHz: 175.0,
  f0SdSemitones: 2.7,
  f0RangeSemitones: 9.2,
  intensitySdDb: 5.0,
  intensityRangeDb: 16.5,
  durationMs: 110,
  ...overrides
})

const baseInput = {
  attemptId: 'attempt-1',
  audioUrl: 'https://r2.example/audio.wav?sig=secret',
  fileId: 'file-1',
  asr: {
    rawText: 'I think business is comfortable',
    cleanText: 'I think business is comfortable',
    scoringText: 'I think business is comfortable',
    provider: 'groq',
    model: 'whisper-large-v3',
    avgLogprob: -0.25,
    confidence: 0.779,
    maxCompressionRatio: 1.35,
    durationSec: 18
  },
  words: [
    { index: 0, text: 'I', startTime: 0, endTime: 0.3, punctuationAfter: '' },
    { index: 1, text: 'think', startTime: 0.4, endTime: 0.8, punctuationAfter: '' },
    { index: 2, text: 'business', startTime: 1.4, endTime: 2.0, punctuationAfter: '' }
  ],
  pauses: [{ startTime: 0.8, endTime: 1.4, duration: 0.6, afterWordIndex: 1 }]
}

describe('SpeechFeaturesService', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const makeProvider = (
    extractAudioFeatures: IAudioAnalysisProvider['extractAudioFeatures']
  ): IAudioAnalysisProvider => ({
    measureSpeech: vi.fn(),
    extractAudioFeatures
  })

  it('combines acoustic measurements, temporal fluency, and ASR quality with no flags for clean speech', async () => {
    const infoSpy = vi.spyOn(logger, 'info').mockImplementation(() => logger)
    const service = new SpeechFeaturesService(makeProvider(vi.fn().mockResolvedValue(makeMeasure())))

    const record = await service.extract(baseInput)

    expect(record.featureVersion).toBe(FEATURE_VERSION)
    expect(record.audio.snrDb).toBe(18.5)
    expect(record.prosody.f0SdSemitones).toBe(2.7)
    expect(record.asrQuality).toEqual({
      avgLogprob: -0.25,
      confidence: 0.779,
      maxCompressionRatio: 1.35
    })
    expect(record.fluency.syllableCount).toBe(4)
    expect(record.qualityFlags).toEqual([])
    expect(infoSpy).toHaveBeenCalledWith(
      '[speech-features] extracted',
      expect.objectContaining({ attemptId: 'attempt-1', fileId: 'file-1', qualityFlags: [] })
    )
  })

  it('derives all soft quality flags from SPEECH_FEATURE_LIMITS', async () => {
    const service = new SpeechFeaturesService(
      makeProvider(
        vi.fn().mockResolvedValue(
          makeMeasure({
            speechSeconds: 3.0,
            snrDb: 5.5,
            clippingRatio: 0.05
          })
        )
      )
    )

    const record = await service.extract({
      ...baseInput,
      asr: { ...baseInput.asr, avgLogprob: -1.4, confidence: 0.247 }
    })

    expect(record.qualityFlags).toEqual([
      SPEECH_QUALITY_FLAG.LOW_SNR,
      SPEECH_QUALITY_FLAG.CLIPPED,
      SPEECH_QUALITY_FLAG.SHORT_SPEECH,
      SPEECH_QUALITY_FLAG.LOW_ASR_CONFIDENCE
    ])
  })

  it('throws AudioUnreadableError when analyzer reports zero speech seconds', async () => {
    const service = new SpeechFeaturesService(
      makeProvider(vi.fn().mockResolvedValue(makeMeasure({ speechSeconds: 0 })))
    )

    await expect(service.extract(baseInput)).rejects.toBeInstanceOf(AudioUnreadableError)
  })
})
