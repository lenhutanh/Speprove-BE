import { describe, expect, it } from 'vitest'
import type { EvidencePronunciation, EvidenceWord } from '../../analysis/attempt-evidence.model'
import { PRONUNCIATION_ACCENT, PRONUNCIATION_EDIT_OP, PRONUNCIATION_SOURCE } from '../../assessment.constants'
import {
  isClosedClassFunctionWord,
  isKnownEnglishWord,
  lowerTrimmedMean,
  selectSpontaneousPronunciationEvidence
} from './spontaneous-pronunciation.util'

const makeWord = (index: number, text: string): EvidenceWord => ({
  index,
  text,
  startTime: index * 0.5,
  endTime: index * 0.5 + 0.4,
  punctuationAfter: ''
})

describe('spontaneous-pronunciation.util', () => {
  it('excludes non-English OOV proper nouns via CMUdict while keeping English words', () => {
    expect(isKnownEnglishWord('Danang')).toBe(false)
    expect(isKnownEnglishWord('Dalat')).toBe(false)
    expect(isKnownEnglishWord('Hoian')).toBe(false)
    expect(isKnownEnglishWord('Shopee')).toBe(false)

    expect(isKnownEnglishWord('Monday')).toBe(true)
    expect(isKnownEnglishWord('English')).toBe(true)
    expect(isKnownEnglishWord('people')).toBe(true)
    expect(isKnownEnglishWord('fast-paced')).toBe(true)
  })

  it('identifies closed-class English function words', () => {
    expect(isClosedClassFunctionWord("It's")).toBe(true)
    expect(isClosedClassFunctionWord('or')).toBe(true)
    expect(isClosedClassFunctionWord('the')).toBe(true)
    expect(isClosedClassFunctionWord('worked')).toBe(false)
    expect(isClosedClassFunctionWord('street')).toBe(false)
  })

  it('drops lower-tail outliers in trimmed mean when sample size >= 4', () => {
    expect(lowerTrimmedMean([-15, -1, -1, -1, -1, -1, -1, -1, -1, -1], 0.1)).toBe(-1)
    expect(lowerTrimmedMean([-6, -1, -1], 0.1)).toBeCloseTo(-8 / 3)
  })

  it('filters function words and OOV words, omits spokenIpa, caps at 8, and uses raw phoneme GOP', () => {
    const words: EvidenceWord[] = [
      makeWord(0, 'Danang'),
      makeWord(1, "it's"),
      makeWord(2, 'or'),
      makeWord(3, 'worked'),
      makeWord(4, 'people'),
      makeWord(5, 'Monday'),
      makeWord(6, 'street')
    ]

    const pronunciation: EvidencePronunciation = {
      source: PRONUNCIATION_SOURCE.GOP,
      accentMatched: PRONUNCIATION_ACCENT.EN_US,
      gopMean: -3.5,
      npviVowel: 49.2,
      scores: { pron: 90, accuracy: 90 },
      words: [
        {
          wordIndex: 0,
          score: 20,
          errorType: 'Mispronunciation',
          expectedIpa: 'kaɪ',
          spokenIpa: 'tʃi',
          phonemes: [{ symbol: 'k', gop: -7.5, editOp: PRONUNCIATION_EDIT_OP.SUBSTITUTION }]
        },
        {
          wordIndex: 1,
          score: 35,
          errorType: 'Mispronunciation',
          expectedIpa: 'ɪts',
          spokenIpa: 'ɪz',
          phonemes: [{ symbol: 't', gop: -6.5, editOp: PRONUNCIATION_EDIT_OP.DELETION }]
        },
        {
          wordIndex: 2,
          score: 52,
          errorType: 'Mispronunciation',
          expectedIpa: 'ɔːɹ',
          spokenIpa: 'oʊ',
          phonemes: [{ symbol: 'ɹ', gop: -6.0, editOp: PRONUNCIATION_EDIT_OP.DELETION }]
        },
        {
          wordIndex: 3,
          score: 85,
          errorType: 'None',
          expectedIpa: 'wɜːkt',
          spokenIpa: 'wɜːk',
          phonemes: [
            { symbol: 'w', gop: -1.0, editOp: PRONUNCIATION_EDIT_OP.MATCH },
            { symbol: 't', gop: -7.5, editOp: PRONUNCIATION_EDIT_OP.DELETION }
          ]
        },
        {
          wordIndex: 4,
          score: 55,
          errorType: 'Mispronunciation',
          expectedIpa: 'piːpəl',
          spokenIpa: 'piːpə',
          phonemes: [
            { symbol: 'p', gop: -3.6, editOp: PRONUNCIATION_EDIT_OP.MATCH },
            { symbol: 'l', gop: -3.8, editOp: PRONUNCIATION_EDIT_OP.MATCH }
          ]
        },
        {
          wordIndex: 5,
          score: 88,
          errorType: 'None',
          expectedIpa: 'mʌndeɪ',
          spokenIpa: 'mʌndeɪ',
          phonemes: [{ symbol: 'm', gop: -0.8, editOp: PRONUNCIATION_EDIT_OP.MATCH }]
        },
        {
          wordIndex: 6,
          score: 82,
          errorType: 'None',
          expectedIpa: 'stɹiːt',
          spokenIpa: 'stɹiːt',
          phonemes: [{ symbol: 's', gop: -1.2, editOp: PRONUNCIATION_EDIT_OP.MATCH }]
        }
      ]
    }

    const result = selectSpontaneousPronunciationEvidence(words, pronunciation)

    expect(result.eligibleContentWordCount).toBe(4)
    expect(result.suspectWords).toEqual([
      {
        wordIndex: 3,
        word: 'worked',
        offsetSec: 1.5,
        expectedIpa: 'wɜːkt'
      }
    ])
    expect(result.suspectWords[0]).not.toHaveProperty('spokenIpa')
    expect(result.contentWordsAccuracy).toBeGreaterThanOrEqual(70)
  })

  it('scales suspect word cap by part (Part 1: 8, Part 3: 12, Part 2: 16)', () => {
    const words = Array.from({ length: 20 }, (_, i) => makeWord(i, 'worked'))
    const pronunciation: EvidencePronunciation = {
      source: PRONUNCIATION_SOURCE.GOP,
      accentMatched: PRONUNCIATION_ACCENT.EN_US,
      gopMean: -6.0,
      npviVowel: 40,
      scores: { pron: 40, accuracy: 40 },
      words: words.map((w) => ({
        wordIndex: w.index,
        score: 35,
        errorType: 'Mispronunciation',
        expectedIpa: 'wɜːkt',
        phonemes: [{ symbol: 't', gop: -7.5, editOp: PRONUNCIATION_EDIT_OP.DELETION }]
      }))
    }

    expect(selectSpontaneousPronunciationEvidence(words, pronunciation, 1).suspectWords).toHaveLength(8)
    expect(selectSpontaneousPronunciationEvidence(words, pronunciation, 3).suspectWords).toHaveLength(12)
    expect(selectSpontaneousPronunciationEvidence(words, pronunciation, 2).suspectWords).toHaveLength(16)
  })
})
