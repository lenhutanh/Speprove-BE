import { PART_KIND } from '../../content/public'
import type { MockTestResult } from './mock-test.model'

export const roundToHalf = (value: number): number => Math.round(value * 2) / 2

const CRITERIA = ['fluency', 'pronunciation', 'lexical', 'grammar'] as const

type Criterion = (typeof CRITERIA)[number]

export type ScoredAttempt = {
  part: number
  summary?: {
    overall?: number | null
    fluency?: number | null
    pronunciation?: number | null
    lexical?: number | null
    grammar?: number | null
    confidence?: number | null
    estimated?: boolean
  } | null
}

const mean = (values: number[]): number | null =>
  values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : null

const criterionMean = (attempts: ScoredAttempt[], key: Criterion): number | null =>
  mean(attempts.map((attempt) => attempt.summary?.[key]).filter((band): band is number => band != null))

export const aggregateResult = (attempts: ScoredAttempt[]): MockTestResult => {
  const parts = [PART_KIND.ONE, PART_KIND.TWO, PART_KIND.THREE]
  const partAttempts = parts.map((part) => attempts.filter((attempt) => attempt.part === part))

  const sessionScores = Object.fromEntries(
    CRITERIA.map((key) => {
      const partMeans = partAttempts
        .map((group) => criterionMean(group, key))
        .filter((value): value is number => value !== null)
      return [key, partMeans.length > 0 ? partMeans.reduce((sum, value) => sum + value, 0) / partMeans.length : 0]
    })
  ) as Record<Criterion, number>

  const overall = roundToHalf(CRITERIA.reduce((sum, key) => sum + sessionScores[key], 0) / CRITERIA.length)

  const byPart = parts.flatMap((part, index) => {
    if (partAttempts[index].length === 0) return []
    const means = Object.fromEntries(CRITERIA.map((key) => [key, criterionMean(partAttempts[index], key)])) as Record<
      Criterion,
      number | null
    >
    const present = CRITERIA.map((key) => means[key]).filter((value): value is number => value !== null)
    const rounded = (value: number | null) => (value === null ? null : roundToHalf(value))
    return [
      {
        part,
        overall:
          present.length > 0 ? roundToHalf(present.reduce((sum, value) => sum + value, 0) / present.length) : null,
        fluency: rounded(means.fluency),
        pronunciation: rounded(means.pronunciation),
        lexical: rounded(means.lexical),
        grammar: rounded(means.grammar)
      }
    ]
  })

  const confidences = attempts
    .map((attempt) => attempt.summary?.confidence)
    .filter((value): value is number => value != null)

  return {
    overall,
    fluency: roundToHalf(sessionScores.fluency),
    pronunciation: roundToHalf(sessionScores.pronunciation),
    lexical: roundToHalf(sessionScores.lexical),
    grammar: roundToHalf(sessionScores.grammar),
    confidence: confidences.length > 0 ? Math.min(...confidences) : null,
    estimated: attempts.some((attempt) => attempt.summary?.estimated === true),
    byPart
  }
}
