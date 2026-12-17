import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { describe, expect, it } from 'vitest'
import { AzurePronunciationAssessmentProvider } from './azure-pronunciation-assessment.provider'

type Mapper = {
  _mapResult: (...args: unknown[]) => { audioDuration: number; words: { offset: number; duration: number }[] }
}

describe('AzurePronunciationAssessmentProvider result mapping', () => {
  it('[AC11] converts ticks of 100 ns to seconds for word timings and the audio duration', () => {
    const provider = new AzurePronunciationAssessmentProvider(new ResilienceRegistry()) as unknown as Mapper
    const json = {
      NBest: [
        {
          PronunciationAssessment: { PronScore: 80 },
          Words: [
            { Word: 'hello', Offset: 5_000_000, Duration: 3_000_000, PronunciationAssessment: { AccuracyScore: 90 } },
            { Word: 'there', Offset: 10_000_000, Duration: 2_500_000, PronunciationAssessment: { AccuracyScore: 70 } }
          ]
        }
      ]
    }

    const result = provider._mapResult({ PronScore: 80 }, json, 'hello there', 40_000_000)

    expect(result.audioDuration).toBe(4)
    expect(result.words.map(({ offset, duration }) => [offset, duration])).toEqual([
      [0.5, 0.3],
      [1, 0.25]
    ])
  })
})
