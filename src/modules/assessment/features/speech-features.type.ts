import { FEATURE_VERSION, SPEECH_QUALITY_FLAG } from './speech-features.constants'

export type SpeechQualityFlag = (typeof SPEECH_QUALITY_FLAG)[keyof typeof SPEECH_QUALITY_FLAG]

export type SpeechFeaturesAudio = {
  speechSeconds: number
  totalSeconds: number
  speechRatio: number
  snrDb: number | null
  clippingRatio: number
}

export type SpeechFeaturesProsody = {
  voicedRatio: number
  f0MeanHz: number | null
  f0SdSemitones: number | null
  f0RangeSemitones: number | null
  intensitySdDb: number | null
  intensityRangeDb: number | null
}

export type SpeechFeaturesAsrQuality = {
  avgLogprob: number | null
  confidence: number | null
  maxCompressionRatio: number | null
}

export type TemporalFluencyMetrics = {
  speechDurationSec: number
  wordCount: number
  syllableCount: number
  speechRateWpm: number
  articulationRateWpm: number
  syllableSpeechRate: number
  syllableArticulationRate: number
  pauseCount: number
  longPauseCount: number
  pauseRatePerMin: number
  meanPauseDurationSec: number
  maxPauseDurationSec: number
  totalPauseDurationSec: number
  pauseRatio: number
  meanLengthOfRunWords: number
  meanLengthOfRunSyllables: number
}

export type SpeechFeaturesRecord = {
  featureVersion: typeof FEATURE_VERSION
  audio: SpeechFeaturesAudio
  prosody: SpeechFeaturesProsody
  asrQuality: SpeechFeaturesAsrQuality
  fluency: TemporalFluencyMetrics
  qualityFlags: SpeechQualityFlag[]
}
