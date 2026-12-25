import { CRITERIA, roundToHalf, ScoredAnswerDto } from '~/modules/practice/public'
import { BAND_GAP_TO_SUGGEST, LEVEL_SOURCE, RECENT_ANSWERS } from '../learning-path.constants'
import type { Criteria, Level } from '../learning-path.type'

export const averageOf = (values: (number | null)[]): number | null => {
  const known = values.filter((value): value is number => value !== null)
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null
}

export const averageBand = (answers: ScoredAnswerDto[]): number | null =>
  averageOf(answers.map((answer) => answer.summary.overall))

export const averageCriteria = (answers: ScoredAnswerDto[]): Criteria =>
  Object.fromEntries(
    CRITERIA.map((criterion) => [criterion, averageOf(answers.map((answer) => answer.summary[criterion]))])
  ) as Criteria

/** A band the learner entered is checked against their answers. The learner decides, the level never changes here. */
export const suggestBand = (level: Level | null, latest: ScoredAnswerDto[]): number | null => {
  if (level?.source !== LEVEL_SOURCE.ENTERED) return null
  const since = latest.filter((answer) => answer.submittedAt >= level.at)
  const average = since.length >= RECENT_ANSWERS ? averageBand(since.slice(0, RECENT_ANSWERS)) : null
  if (average === null || Math.abs(average - level.overall) < BAND_GAP_TO_SUGGEST) return null
  return roundToHalf(average)
}
