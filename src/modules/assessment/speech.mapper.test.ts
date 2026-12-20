import { describe, expect, it } from 'vitest'
import { SpeechMapper } from './speech.mapper'
import type { PronunciationAssessmentResult } from './adapters/speech-assessment/pronunciation-assessment.provider.interface'

const mapper = new SpeechMapper()

type Word = PronunciationAssessmentResult['words'][number]

const word = (wordIndex: number, text: string, offset: number, duration: number, accuracyScore = 90): Word => ({
  wordIndex,
  word: text,
  accuracyScore,
  errorType: 'None',
  offset,
  duration,
  syllables: [],
  phonemes: []
})

const words = [
  word(0, 'I', 0, 0.3, 95),
  word(1, 'think', 0.4, 0.4, 60),
  word(2, 'that', 0.8, 0.2),
  word(3, 'it', 2.2, 0.2),
  word(4, 'is', 2.5, 0.1),
  word(5, 'good', 3, 0.5)
]

const result = (overrides: Partial<PronunciationAssessmentResult> = {}): PronunciationAssessmentResult => ({
  transcript: 'I think that it is good',
  audioDuration: 4,
  speechDuration: 3.5,
  pronunciationScore: 82,
  accuracyScore: 85,
  completenessScore: 100,
  fluencyScore: 78,
  prosody: { score: 70, rhythm: 0, stress: 0, intonation: 0 },
  words,
  ...overrides
})

describe('SpeechMapper evidence', () => {
  it('[AC11] stores each word with its start, its end in seconds and its punctuation', () => {
    const display = mapper.buildDisplayTranscript(words, 'I think that, it is good.')

    expect(mapper.toEvidenceWords(display.words)).toEqual([
      { index: 0, text: 'I', startTime: 0, endTime: 0.3, punctuationAfter: '' },
      { index: 1, text: 'think', startTime: 0.4, endTime: 0.8, punctuationAfter: '' },
      { index: 2, text: 'that', startTime: 0.8, endTime: 1, punctuationAfter: ',' },
      { index: 3, text: 'it', startTime: 2.2, endTime: 2.4000000000000004, punctuationAfter: '' },
      { index: 4, text: 'is', startTime: 2.5, endTime: 2.6, punctuationAfter: '' },
      { index: 5, text: 'good', startTime: 3, endTime: 3.5, punctuationAfter: '.' }
    ])
  })

  it('[AC11, AC12] keeps the five Azure scores and drops the raw payload', () => {
    const evidence = mapper.toEvidencePronunciation(result())

    expect(evidence.source).toBe('AZURE')
    expect(evidence.scores).toEqual({ pron: 82, accuracy: 85, fluency: 78, completeness: 100, prosody: 70 })
    expect(evidence.words[1]).toEqual({
      wordIndex: 1,
      score: 60,
      errorType: 'None',
      expectedIpa: undefined,
      spokenIpa: undefined,
      phonemes: []
    })
    expect(JSON.stringify(evidence)).not.toContain('raw')
  })

  it('preserves GOP source, accentMatched, npviVowel, gopMean, and per-phoneme gop', () => {
    const evidence = mapper.toEvidencePronunciation(
      result({
        source: 'GOP',
        accentMatched: 'EN_GB',
        npviVowel: 59.3,
        gopMean: -1.25,
        words: [
          {
            ...word(0, 'car', 0.1, 0.4, 88),
            phonemes: [
              {
                phoneme: 'k',
                expectedIpa: 'k',
                spokenIpa: 'k',
                accuracyScore: 92,
                gop: -0.35,
                editOp: 'MATCH',
                offset: 0.1,
                duration: 0.15,
                nBestPhonemes: []
              }
            ]
          }
        ]
      })
    )

    expect(evidence).toMatchObject({
      source: 'GOP',
      accentMatched: 'EN_GB',
      npviVowel: 59.3,
      gopMean: -1.25
    })
    expect(evidence.words[0].phonemes[0]).toMatchObject({
      symbol: 'k',
      gop: -0.35,
      editOp: 'MATCH'
    })
  })
})

describe('SpeechMapper transcripts', () => {
  it('[AC12] takes punctuation from the source transcript and renders it attached to the word', () => {
    const display = mapper.buildDisplayTranscript(words, 'I think that, it is good.')

    expect(display.transcript).toBe('I think that, it is good.')
    expect(display.words.map((item) => item.punctuationAfter)).toEqual(['', '', ',', '', '', '.'])
    expect(mapper.buildScoringTranscript(display.words)).toBe('I think that, it is good.')
  })

  it('[AC12] keeps the assessed words when the source transcript has an extra word', () => {
    const display = mapper.buildDisplayTranscript(words, 'I really think that it is good!')

    expect(display.transcript).toBe('I think that it is good!')
  })

  it('[AC12] renders plain words when the source transcript has no punctuation', () => {
    expect(mapper.buildDisplayTranscript(words, '').transcript).toBe('I think that it is good')
  })
})
