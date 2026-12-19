import { describe, expect, it, vi } from 'vitest'
import { FEATURE_VERSION } from '../../features/speech-features.constants'
import type { SpeechFeaturesService } from '../../features/speech-features.service'
import type { SpeechFeaturesRecord } from '../../features/speech-features.type'
import type { PipelineState } from '../pipeline-state'
import { FeaturesStage } from './features.stage'

const sampleFeatures: SpeechFeaturesRecord = {
  featureVersion: FEATURE_VERSION,
  audio: {
    speechSeconds: 10.5,
    totalSeconds: 12.0,
    speechRatio: 0.875,
    snrDb: 20.1,
    clippingRatio: 0
  },
  prosody: {
    voicedRatio: 0.72,
    f0MeanHz: 182.4,
    f0SdSemitones: 2.5,
    f0RangeSemitones: 8.7,
    intensitySdDb: 4.9,
    intensityRangeDb: 15.8
  },
  asrQuality: {
    avgLogprob: -0.22,
    confidence: 0.803,
    maxCompressionRatio: 1.3
  },
  fluency: {
    speechDurationSec: 11.2,
    wordCount: 25,
    syllableCount: 36,
    speechRateWpm: 133.9,
    articulationRateWpm: 147.1,
    syllableSpeechRate: 3.21,
    syllableArticulationRate: 3.53,
    pauseCount: 2,
    longPauseCount: 0,
    pauseRatePerMin: 10.7,
    meanPauseDurationSec: 0.5,
    maxPauseDurationSec: 0.6,
    totalPauseDurationSec: 1.0,
    pauseRatio: 0.09,
    meanLengthOfRunWords: 8.3,
    meanLengthOfRunSyllables: 12.0
  },
  qualityFlags: []
}

const makeState = (): PipelineState => ({
  input: { attemptId: 'a-1', audioFileId: 'f-1', questionContent: 'Describe a book', part: 2 },
  stages: [],
  asr: {
    rawText: 'I love reading books',
    cleanText: 'I love reading books',
    scoringText: 'I love reading books',
    provider: 'groq',
    model: 'whisper-large-v3',
    avgLogprob: -0.22,
    confidence: 0.803,
    maxCompressionRatio: 1.3,
    durationSec: 12
  },
  words: [],
  pronunciation: [],
  pauses: [],
  features: null,
  judgements: [],
  versions: {}
})

describe('FeaturesStage', () => {
  it('fetches a fresh audio URL, delegates to SpeechFeaturesService, and records features version', async () => {
    const extract = vi.fn().mockResolvedValue(sampleFeatures)
    const getUrl = vi.fn().mockResolvedValue('https://r2.example/fresh-url')
    const stage = new FeaturesStage({ extract } as unknown as SpeechFeaturesService, { getUrl })
    const state = makeState()

    await stage.run(state)

    expect(getUrl).toHaveBeenCalledWith('f-1')
    expect(extract).toHaveBeenCalledWith({
      attemptId: 'a-1',
      audioUrl: 'https://r2.example/fresh-url',
      fileId: 'f-1',
      asr: state.asr,
      words: state.words,
      pauses: state.pauses
    })
    expect(state.features).toEqual(sampleFeatures)
    expect(state.versions.features).toEqual({
      provider: 'speprove-analyzer',
      config: FEATURE_VERSION
    })
  })
})
