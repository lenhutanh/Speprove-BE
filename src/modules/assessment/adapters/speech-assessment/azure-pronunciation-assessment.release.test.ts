import { PassThrough } from 'node:stream'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { AzurePronunciationAssessmentProvider } from './azure-pronunciation-assessment.provider'

const sdkState = vi.hoisted(() => ({
  recognizer: null as null | Record<string, unknown>,
  pushStream: { write: vi.fn(), close: vi.fn() }
}))

vi.mock('microsoft-cognitiveservices-speech-sdk', () => {
  class SpeechRecognizer {
    public close = vi.fn()
    public startContinuousRecognitionAsync = vi.fn()
    public stopContinuousRecognitionAsync = vi.fn((callback?: () => void) => callback?.())
    constructor() {
      sdkState.recognizer = this as unknown as Record<string, unknown>
    }
  }
  class PronunciationAssessmentConfig {
    public applyTo = vi.fn()
  }
  return {
    SpeechConfig: { fromSubscription: () => ({}) },
    PronunciationAssessmentConfig,
    PronunciationAssessmentGradingSystem: { HundredMark: 1 },
    PronunciationAssessmentGranularity: { Phoneme: 1 },
    AudioStreamFormat: { getWaveFormatPCM: () => ({}) },
    AudioInputStream: { createPushStream: () => sdkState.pushStream },
    AudioConfig: { fromStreamInput: () => ({}) },
    SpeechRecognizer,
    ResultReason: { RecognizedSpeech: 3 },
    CancellationReason: { Error: 1 },
    PropertyId: { SpeechServiceResponse_JsonResult: 1 }
  }
})

type Runner = {
  _runAssessment(stream: PassThrough, text: string, signal: AbortSignal): Promise<unknown>
}

describe('AzurePronunciationAssessmentProvider resources', () => {
  beforeEach(() => {
    sdkState.pushStream.close.mockClear()
    sdkState.recognizer = null
  })

  it('[AC15] closes the recognizer and both streams when the call is aborted', async () => {
    const provider = new AzurePronunciationAssessmentProvider(new ResilienceRegistry()) as unknown as Runner
    const stream = new PassThrough()
    const controller = new AbortController()

    const pending = provider._runAssessment(stream, 'text', controller.signal)
    controller.abort(new Error('timeout'))

    await expect(pending).rejects.toThrow('timeout')
    expect(sdkState.recognizer?.close).toHaveBeenCalledTimes(1)
    expect(sdkState.pushStream.close).toHaveBeenCalledTimes(1)
    expect(stream.destroyed).toBe(true)
  })

  it('[AC15] closes everything once when the audio stream fails', async () => {
    const provider = new AzurePronunciationAssessmentProvider(new ResilienceRegistry()) as unknown as Runner
    const stream = new PassThrough()

    const pending = provider._runAssessment(stream, 'text', new AbortController().signal)
    stream.emit('error', new Error('download broke'))

    await expect(pending).rejects.toThrow('download broke')
    expect(sdkState.recognizer?.close).toHaveBeenCalledTimes(1)
  })
})
