import { describe, expect, it, vi } from 'vitest'
import {
  GOP_PRONUNCIATION_INFO,
  PRONUNCIATION_ACCENT,
  PRONUNCIATION_EDIT_OP,
  PRONUNCIATION_ERROR_TYPE,
  PRONUNCIATION_SOURCE
} from '../../assessment.constants'
import type { IAudioAnalysisProvider, PronunciationMeasure } from '../../ports/audio-analysis.provider.interface'
import { RuleBasedScorer } from '../evaluator/rule-based-scorer.service'
import { GopPronunciationAssessmentProvider, gopToScore100 } from './gop-pronunciation-assessment.provider'

describe('gopToScore100', () => {
  it('maps raw GOP monotonically into [0, 100] and handles non-finite inputs', () => {
    expect(gopToScore100(0)).toBeGreaterThan(gopToScore100(-3.9))
    expect(gopToScore100(-3.9)).toBe(50)
    expect(gopToScore100(-3.9)).toBeGreaterThan(gopToScore100(-10))
    expect(gopToScore100(0)).toBeLessThanOrEqual(100)
    expect(gopToScore100(-20)).toBeGreaterThanOrEqual(0)
    expect(gopToScore100(Number.NaN)).toBe(0)
  })
})

describe('GopPronunciationAssessmentProvider', () => {
  it('maps raw analyzer measurements to BE PronunciationAssessmentResult with dynamic modelName and no fake zeros', async () => {
    const measured: PronunciationMeasure = {
      modelName: 'wav2vec2-xlsr53-espeak-int8-v1',
      accentMatched: PRONUNCIATION_ACCENT.EN_GB,
      audioDuration: 3.2,
      speechDuration: 2.5,
      gopMean: -1.4,
      gopStd: 0.9,
      npviVowel: 61.5,
      durationMs: 210,
      words: [
        {
          wordIndex: 0,
          word: 'water',
          offset: 0.1,
          duration: 0.4,
          gopMean: -0.4,
          expectedIpa: 'wɔːtə',
          spokenIpa: 'wɔːɾə',
          editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION,
          phonemes: [
            {
              symbol: 't',
              expectedIpa: 't',
              spokenIpa: 'ɾ',
              gop: -0.6,
              editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION,
              isVowel: false,
              offset: 0.1,
              duration: 0.1
            }
          ]
        },
        {
          wordIndex: 1,
          word: 'think',
          offset: 0.6,
          duration: 0.4,
          gopMean: -6.4,
          expectedIpa: 'θɪŋk',
          spokenIpa: 'sɪŋk',
          editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION,
          phonemes: [
            {
              symbol: 'θ',
              expectedIpa: 'θ',
              spokenIpa: 's',
              gop: -8.6,
              editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION,
              isVowel: false,
              offset: 0.6,
              duration: 0.12
            }
          ]
        },
        {
          wordIndex: 2,
          word: 'now',
          offset: 1.2,
          duration: 0.1,
          gopMean: -13.5,
          expectedIpa: 'naʊ',
          spokenIpa: '',
          editOp: PRONUNCIATION_EDIT_OP.DELETION,
          phonemes: []
        },
        {
          wordIndex: 3,
          word: 'car',
          offset: 1.5,
          duration: 0.3,
          gopMean: -5.5,
          expectedIpa: 'kɑː',
          spokenIpa: 'kɑːɹə',
          editOp: PRONUNCIATION_EDIT_OP.INSERTION,
          phonemes: []
        },
        {
          wordIndex: 4,
          word: 'a',
          offset: 1.9,
          duration: 0.06,
          gopMean: -4.2,
          expectedIpa: 'ɐ',
          spokenIpa: '',
          editOp: PRONUNCIATION_EDIT_OP.DELETION,
          phonemes: []
        }
      ]
    }
    const audioAnalysisProvider = {
      measureSpeech: vi.fn(),
      extractAudioFeatures: vi.fn(),
      assessPronunciation: vi.fn(async () => measured)
    } as unknown as IAudioAnalysisProvider

    const provider = new GopPronunciationAssessmentProvider(audioAnalysisProvider)
    const result = await provider.assess('https://r2.example/audio.wav', 'water think now car a', { fileId: 'file-1' })

    expect(audioAnalysisProvider.assessPronunciation).toHaveBeenCalledWith({
      audioUrl: 'https://r2.example/audio.wav',
      referenceText: 'water think now car a',
      fileId: 'file-1',
      requestId: undefined
    })
    expect(result.source).toBe(PRONUNCIATION_SOURCE.GOP)
    expect(result.accentMatched).toBe(PRONUNCIATION_ACCENT.EN_GB)
    expect(result.npviVowel).toBe(61.5)
    expect(result.gopMean).toBe(-1.4)
    expect(result.accuracyScore).toBe(gopToScore100(-1.4))
    expect(result.fluencyScore).toBeUndefined()
    expect(result.prosody?.score).toBeUndefined()
    expect(result.prosody?.rhythm).toBe(61.5)
    expect(result.version).toEqual({
      provider: GOP_PRONUNCIATION_INFO.name,
      model: 'wav2vec2-xlsr53-espeak-int8-v1',
      config: GOP_PRONUNCIATION_INFO.config
    })
    expect(result.words.map((w) => w.errorType)).toEqual([
      PRONUNCIATION_ERROR_TYPE.NONE,
      PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION,
      PRONUNCIATION_ERROR_TYPE.OMISSION,
      PRONUNCIATION_ERROR_TYPE.INSERTION,
      PRONUNCIATION_ERROR_TYPE.MISPRONUNCIATION
    ])
    expect(result.words[0].accuracyScore).toBeGreaterThan(80)
    expect(result.words[1].accuracyScore).toBeLessThan(35)
    expect(result.words[1].phonemes[0]).toMatchObject({
      phoneme: 'θ',
      expectedIpa: 'θ',
      spokenIpa: 's',
      gop: -8.6,
      editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION
    })
    expect(result.pronunciationScore).toBe(result.accuracyScore)
    expect(result.completenessScore).toBeUndefined()
  })

  it('does not drag down RuleBasedScorer band when prosody score is omitted by GOP', async () => {
    const cleanMeasured: PronunciationMeasure = {
      modelName: 'wav2vec2-xlsr53-espeak-int8-v1',
      accentMatched: PRONUNCIATION_ACCENT.EN_US,
      audioDuration: 2.0,
      speechDuration: 1.8,
      gopMean: -0.1,
      gopStd: 0.05,
      npviVowel: 60.0,
      durationMs: 120,
      words: [
        {
          wordIndex: 0,
          word: 'hello',
          offset: 0.1,
          duration: 0.4,
          gopMean: -0.1,
          expectedIpa: 'həloʊ',
          spokenIpa: 'həloʊ',
          editOp: PRONUNCIATION_EDIT_OP.MATCH,
          phonemes: []
        }
      ]
    }
    const audioAnalysisProvider = {
      measureSpeech: vi.fn(),
      extractAudioFeatures: vi.fn(),
      assessPronunciation: vi.fn(async () => cleanMeasured)
    } as unknown as IAudioAnalysisProvider

    const result = await new GopPronunciationAssessmentProvider(audioAnalysisProvider).assess(
      'https://r2.example/clean.wav',
      'hello',
      { fileId: 'file-2' }
    )
    const band = new RuleBasedScorer().pronunciation({
      transcript: 'hello',
      question: 'Greet me',
      part: 1,
      speechAnalysis: {
        pronunciationCandidates: {
          scores: {
            pronScore: result.pronunciationScore,
            accuracyScore: result.accuracyScore,
            prosodyScore: result.prosody?.score
          }
        }
      }
    })
    expect(band.band).toBeGreaterThanOrEqual(8)
  })
})
