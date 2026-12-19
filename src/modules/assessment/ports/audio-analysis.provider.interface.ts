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

export class AudioUnreadableError extends Error {
  public readonly statusCode = StatusCodes.UNPROCESSABLE_ENTITY

  constructor(message = 'Audio cannot be read') {
    super(message)
    this.name = 'AudioUnreadableError'
  }
}

export interface IAudioAnalysisProvider {
  measureSpeech(input: MeasureSpeechInput): Promise<SpeechMeasure>
}
