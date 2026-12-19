import { StatusCodes } from 'http-status-codes'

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

export interface IAudioAnalysisProvider {
  measureSpeech(input: MeasureSpeechInput): Promise<SpeechMeasure>
  extractAudioFeatures(input: ExtractAudioFeaturesInput): Promise<AudioFeaturesMeasure>
}
