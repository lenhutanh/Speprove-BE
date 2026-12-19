import { describe, expect, it } from 'vitest'
import { SpeechMapper } from '../speech.mapper'
import type { PronunciationAssessmentResult } from '../adapters/speech-assessment/pronunciation-assessment.provider.interface'
import { computeFluencyMetrics, computeTemporalFluency, extractPauses } from './fluency-metrics.util'

const mapper = new SpeechMapper()

type Word = PronunciationAssessmentResult['words'][number]

const word = (wordIndex: number, text: string, offset: number, duration: number): Word => ({
  wordIndex,
  word: text,
  accuracyScore: 90,
  errorType: 'None',
  offset,
  duration,
  syllables: [],
  phonemes: []
})

const metricsOf = (words: Word[]) => {
  const evidence = mapper.toEvidenceWords(words)
  return computeFluencyMetrics(evidence, extractPauses(evidence))
}

describe('computeFluencyMetrics', () => {
  it('[AC12] counts only the silences of 0.25 seconds or more as pauses', () => {
    const fluencyMetrics = metricsOf([
      word(0, 'I', 0, 0.3),
      word(1, 'think', 0.4, 0.4),
      word(2, 'that', 0.8, 0.2),
      word(3, 'it', 2.2, 0.2),
      word(4, 'is', 2.5, 0.1),
      word(5, 'good', 3, 0.5)
    ])

    expect(fluencyMetrics).toEqual({
      speechDuration: 3.5,
      wordCount: 6,
      speechRate: 102.9,
      articulationRate: 189.5,
      pauseCount: 2,
      longPauseCount: 1,
      totalPauseDuration: 1.6,
      pauseRatio: 0.46,
      meanLengthOfRun: 3,
      pauses: [
        { startTime: 1, endTime: 2.2, duration: 1.2, afterWordIndex: 2 },
        { startTime: 2.6, endTime: 3, duration: 0.4, afterWordIndex: 4 }
      ]
    })
  })

  it('[AC12] keeps a silence of exactly 0.25 seconds and drops one just below it', () => {
    const evidence = mapper.toEvidenceWords([word(0, 'a', 0, 1), word(1, 'b', 1.25, 1), word(2, 'c', 2.49, 1)])

    expect(extractPauses(evidence).map((pause) => pause.afterWordIndex)).toEqual([0])
  })

  it('[AC12] counts a gap of exactly one second as a long pause and ignores words that touch', () => {
    const fluencyMetrics = metricsOf([word(0, 'a', 0, 1), word(1, 'b', 1, 1), word(2, 'c', 3, 1)])

    expect(fluencyMetrics.pauseCount).toBe(1)
    expect(fluencyMetrics.longPauseCount).toBe(1)
    expect(fluencyMetrics.meanLengthOfRun).toBe(1.5)
    expect(fluencyMetrics.speechDuration).toBe(4)
  })

  it('[AC12] returns zero rates and no pauses for an answer without words', () => {
    expect(metricsOf([])).toMatchObject({
      wordCount: 0,
      speechDuration: 0,
      speechRate: 0,
      articulationRate: 0,
      pauseCount: 0,
      pauseRatio: 0,
      meanLengthOfRun: 0,
      pauses: []
    })
  })
})

describe('computeTemporalFluency', () => {
  it('computes syllable rates, pause rate, mean/max pause, and MLR split on all pauses >= 0.25s', () => {
    const evidence = mapper.toEvidenceWords([
      word(0, 'I', 0, 0.3),
      word(1, 'think', 0.4, 0.4),
      word(2, 'business', 0.8, 0.2),
      word(3, 'is', 2.2, 0.2),
      word(4, 'very', 2.5, 0.1),
      word(5, 'comfortable', 3.0, 0.5)
    ])
    const pauses = extractPauses(evidence)
    const result = computeTemporalFluency(evidence, pauses)

    expect(result).toEqual({
      speechDurationSec: 3.5,
      wordCount: 6,
      syllableCount: 11,
      speechRateWpm: 102.9,
      articulationRateWpm: 189.5,
      syllableSpeechRate: 3.14,
      syllableArticulationRate: 5.79,
      pauseCount: 2,
      longPauseCount: 1,
      pauseRatePerMin: 34.3,
      meanPauseDurationSec: 0.8,
      maxPauseDurationSec: 1.2,
      totalPauseDurationSec: 1.6,
      pauseRatio: 0.46,
      meanLengthOfRunWords: 2,
      meanLengthOfRunSyllables: 3.7
    })
  })

  it('returns zero metrics for empty words', () => {
    expect(computeTemporalFluency([], [])).toEqual({
      speechDurationSec: 0,
      wordCount: 0,
      syllableCount: 0,
      speechRateWpm: 0,
      articulationRateWpm: 0,
      syllableSpeechRate: 0,
      syllableArticulationRate: 0,
      pauseCount: 0,
      longPauseCount: 0,
      pauseRatePerMin: 0,
      meanPauseDurationSec: 0,
      maxPauseDurationSec: 0,
      totalPauseDurationSec: 0,
      pauseRatio: 0,
      meanLengthOfRunWords: 0,
      meanLengthOfRunSyllables: 0
    })
  })
})
