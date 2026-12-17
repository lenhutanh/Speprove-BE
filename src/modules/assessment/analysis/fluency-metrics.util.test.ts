import { describe, expect, it } from 'vitest'
import { SpeechMapper } from '../speech.mapper'
import type { PronunciationAssessmentResult } from '../adapters/speech-assessment/pronunciation-assessment.provider.interface'
import { computeFluencyMetrics, extractPauses } from './fluency-metrics.util'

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
