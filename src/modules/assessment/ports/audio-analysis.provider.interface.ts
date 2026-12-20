import { StatusCodes } from 'http-status-codes'
import type { PronunciationAccent, PronunciationEditOp } from '../assessment.constants'

export interface MeasureSpeechInput {
  audioUrl: string
  fileId: string
  requestId?: string
}

export interface SpeechMeasure {
  speechSeconds: number
  totalSeconds: number
  durationMs: number
}

export interface ExtractAudioFeaturesInput {
  audioUrl: string
  fileId: string
  requestId?: string
}

export interface AudioFeaturesMeasure {
  speechSeconds: number
  totalSeconds: number
  speechRatio: number
  snrDb: number | null
  clippingRatio: number
  voicedRatio: number
  f0MeanHz: number | null
  f0SdSemitones: number | null
  f0RangeSemitones: number | null
  intensitySdDb: number | null
  intensityRangeDb: number | null
  durationMs: number
}

export class AudioUnreadableError extends Error {
  public readonly status = StatusCodes.UNPROCESSABLE_ENTITY
  public readonly statusCode = StatusCodes.UNPROCESSABLE_ENTITY

  constructor(message = 'Audio cannot be read') {
    super(message)
    this.name = 'AudioUnreadableError'
  }
}

export interface AssessPronunciationInput {
  audioUrl: string
  referenceText: string
  fileId: string
  requestId?: string
}

export interface PronunciationPhoneMeasure {
  symbol: string
  expectedIpa: string
  spokenIpa: string
  gop: number
  editOp: PronunciationEditOp
  isVowel: boolean
  offset: number
  duration: number
}

export interface PronunciationWordMeasure {
  wordIndex: number
  word: string
  offset: number
  duration: number
  gopMean: number
  expectedIpa: string
  spokenIpa: string
  editOp: PronunciationEditOp
  phonemes: PronunciationPhoneMeasure[]
}

export interface PronunciationMeasure {
  modelName: string
  accentMatched: PronunciationAccent
  audioDuration: number
  speechDuration: number
  gopMean: number
  gopStd: number
  npviVowel: number | null
  words: PronunciationWordMeasure[]
  durationMs: number
}

export interface IAudioAnalysisProvider {
  measureSpeech(input: MeasureSpeechInput): Promise<SpeechMeasure>
  extractAudioFeatures(input: ExtractAudioFeaturesInput): Promise<AudioFeaturesMeasure>
  assessPronunciation(input: AssessPronunciationInput): Promise<PronunciationMeasure>
}
