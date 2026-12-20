import { describe, expect, it, vi } from 'vitest'
import type { IPronunciationAssessmentProvider } from '../../adapters/speech-assessment/pronunciation-assessment.provider.interface'
import { GOP_PRONUNCIATION_INFO, PRONUNCIATION_ACCENT, PRONUNCIATION_SOURCE, STAGE } from '../../assessment.constants'
import type { IAudioUrlProvider } from '../../ports/audio-url.provider.interface'
import { SpeechMapper } from '../../speech.mapper'
import type { PipelineState } from '../pipeline-state'
import { PronunciationStage } from './pronunciation.stage'

const makeState = (overrides: Partial<PipelineState> = {}): PipelineState => ({
  input: { attemptId: 'att-1', audioFileId: 'file-1', questionContent: 'Describe a place', part: 2 },
  stages: [],
  asr: {
    rawText: 'Hello world.',
    cleanText: 'Hello world.',
    scoringText: 'Hello world.',
    provider: 'groq',
    model: 'whisper-large-v3',
    durationSec: 2.0
  },
  features: null,
  words: [],
  pauses: [],
  pronunciation: [],
  judgements: [],
  versions: { pipeline: 'v1' },
  ...overrides
})

describe('PronunciationStage', () => {
  it('delegates to injected provider, extracts pauses, and persists GOP metadata and version', async () => {
    const assess = vi.fn(async () => ({
      source: PRONUNCIATION_SOURCE.GOP,
      transcript: 'Hello world',
      audioDuration: 2.0,
      speechDuration: 1.5,
      pronunciationScore: 84,
      accuracyScore: 80,
      completenessScore: 100,
      npviVowel: 55.2,
      accentMatched: PRONUNCIATION_ACCENT.EN_US,
      gopMean: -1.1,
      version: {
        provider: GOP_PRONUNCIATION_INFO.name,
        model: 'wav2vec2-xlsr53-espeak-int8-v1',
        config: GOP_PRONUNCIATION_INFO.config
      },
      prosody: { rhythm: 55.2 },
      words: [
        {
          wordIndex: 0,
          word: 'Hello',
          accuracyScore: 88,
          errorType: 'None',
          offset: 0.1,
          duration: 0.3,
          syllables: [],
          phonemes: []
        },
        {
          wordIndex: 1,
          word: 'world',
          accuracyScore: 72,
          errorType: 'None',
          offset: 0.8,
          duration: 0.4,
          syllables: [],
          phonemes: []
        }
      ]
    }))
    const provider: IPronunciationAssessmentProvider = { assess }
    const urlProvider: IAudioUrlProvider = { getUrl: vi.fn(async () => 'https://r2.example/signed.wav') }
    const stage = new PronunciationStage(provider, new SpeechMapper(), urlProvider)
    const state = makeState()

    await stage.run(state)

    expect(stage.name).toBe(STAGE.PRONUNCIATION)
    expect(assess).toHaveBeenCalledWith('https://r2.example/signed.wav', 'hello world', { fileId: 'file-1' })
    expect(state.words).toHaveLength(2)
    expect(state.pauses).toHaveLength(1)
    expect(state.pronunciation[0]).toMatchObject({
      source: PRONUNCIATION_SOURCE.GOP,
      accentMatched: PRONUNCIATION_ACCENT.EN_US,
      npviVowel: 55.2,
      gopMean: -1.1
    })
    expect(state.versions.pronunciation).toEqual({
      provider: GOP_PRONUNCIATION_INFO.name,
      model: 'wav2vec2-xlsr53-espeak-int8-v1',
      config: GOP_PRONUNCIATION_INFO.config
    })
  })

  it('throws when ASR output is missing', async () => {
    const provider: IPronunciationAssessmentProvider = { assess: vi.fn() }
    const urlProvider: IAudioUrlProvider = { getUrl: vi.fn() }
    const stage = new PronunciationStage(provider, new SpeechMapper(), urlProvider)

    await expect(stage.run(makeState({ asr: null }))).rejects.toThrow('PRONUNCIATION')
  })
})
