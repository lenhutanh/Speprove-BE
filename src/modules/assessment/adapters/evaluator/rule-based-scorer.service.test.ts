import { describe, expect, it } from 'vitest'
import { RuleBasedScorer } from './rule-based-scorer.service'
import type { EvaluateInput } from './llm-evaluator.service'

const scorer = new RuleBasedScorer()

const inputWith = (scores: Record<string, number | undefined>) =>
  ({
    transcript: '',
    question: '',
    part: 1,
    speechAnalysis: { pronunciationCandidates: { scores } }
  }) as unknown as EvaluateInput

describe('RuleBasedScorer.pronunciation', () => {
  it('[AC12] gives band 8 and confidence 0.89 for strong accuracy, pronunciation and prosody', () => {
    const result = scorer.pronunciation(inputWith({ accuracyScore: 96, pronScore: 92, prosodyScore: 85 }))

    expect(result).toEqual({ band: 8, confidence: 0.89 })
  })

  it('[AC12] lifts the band to 7 when the three scores pass the 85, 80 and 70 floors', () => {
    const result = scorer.pronunciation(inputWith({ accuracyScore: 85, pronScore: 80, prosodyScore: 70 }))

    expect(result.band).toBe(7)
  })

  it('[AC12] maps the weighted score to a band without the lift when a score is below the floors', () => {
    const result = scorer.pronunciation(inputWith({ accuracyScore: 70, pronScore: 70, prosodyScore: 70 }))

    expect(result).toEqual({ band: 5, confidence: 0.89 })
  })

  it('[AC12] averages the two available scores and lowers the confidence when prosody is missing', () => {
    const result = scorer.pronunciation(inputWith({ accuracyScore: 80, pronScore: 78 }))

    expect(result).toEqual({ band: 6, confidence: 0.81 })
  })

  it('[AC12] returns no band when no score is available', () => {
    expect(scorer.pronunciation(inputWith({}))).toEqual({ band: null })
  })

  it.each([
    [96, 9],
    [94, 8],
    [90, 8],
    [88, 7],
    [83, 7],
    [81, 6],
    [75, 6],
    [73, 5],
    [65, 5],
    [63, 4],
    [53, 4],
    [51, 3],
    [37, 3],
    [35, 2],
    [19, 2],
    [17, 1]
  ])('[AC12] maps a base score of %s to band %s', (score, band) => {
    const result = scorer.pronunciation(inputWith({ accuracyScore: score, pronScore: score }))

    expect(result.band).toBe(band)
  })
})
