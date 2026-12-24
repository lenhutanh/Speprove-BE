import type { PartKind } from '~/modules/content/public'
import { CRITERIA, Criterion, roundToHalf, ScoredAnswerDto } from '~/modules/practice/public'
import { BAND_GAP_TO_SUGGEST, FOCUS_WEEKS_MAX, LEVEL_SOURCE, RECENT_ANSWERS } from '../learning-path.constants'
import type { Criteria, Focus, Level } from '../learning-path.type'

const PARTS: readonly PartKind[] = [1, 2, 3]

export const averageOf = (values: (number | null)[]): number | null => {
  const known = values.filter((value): value is number => value !== null)
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : null
}

const lowest = <T extends { average: number }>(items: T[]): T | undefined =>
  items.reduce<T | undefined>((low, item) => (low && low.average <= item.average ? low : item), undefined)

export const averageBand = (answers: ScoredAnswerDto[]): number | null =>
  averageOf(answers.map((answer) => answer.summary.overall))

export const averageCriteria = (answers: ScoredAnswerDto[]): Criteria =>
  Object.fromEntries(
    CRITERIA.map((criterion) => [criterion, averageOf(answers.map((answer) => answer.summary[criterion]))])
  ) as Criteria

/** `lastFocuses` are the focus criteria of the weeks before, newest first. */
export const pickFocus = (
  answers: ScoredAnswerDto[],
  targetBand: number,
  lastFocuses: (Criterion | null)[]
): Focus | null => {
  const averages = CRITERIA.flatMap((criterion) => {
    const average = averageOf(answers.map((answer) => answer.summary[criterion]))
    return average === null ? [] : [{ criterion, average }]
  })
  const weakest = lowest(averages)
  if (!weakest) return null

  const recent = lastFocuses.slice(0, FOCUS_WEEKS_MAX)
  const isWornOut = recent.length === FOCUS_WEEKS_MAX && recent.every((criterion) => criterion === weakest.criterion)
  const others = averages.filter((item) => item !== weakest && item.average < targetBand)
  const { criterion, average } = (isWornOut && lowest(others)) || weakest

  const parts = PARTS.flatMap((part) => {
    const ofPart = averageOf(answers.filter((item) => item.part === part).map((item) => item.summary[criterion]))
    return ofPart === null ? [] : [{ part, average: ofPart }]
  })
  return { criterion, part: lowest(parts)?.part ?? PARTS[0], average }
}

/** A band the learner entered is checked against their answers. The learner decides, the level never changes here. */
export const suggestBand = (level: Level | null, recentAnswers: ScoredAnswerDto[]): number | null => {
  if (level?.source !== LEVEL_SOURCE.ENTERED) return null
  const since = recentAnswers.filter((answer) => answer.submittedAt >= level.at)
  const average = since.length >= RECENT_ANSWERS ? averageBand(since.slice(0, RECENT_ANSWERS)) : null
  if (average === null || Math.abs(average - level.overall) < BAND_GAP_TO_SUGGEST) return null
  return roundToHalf(average)
}
