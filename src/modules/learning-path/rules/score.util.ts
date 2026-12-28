import type { PartKind } from '~/modules/content/public'
import { CRITERIA, Criterion, ScoredAnswerDto } from '~/modules/practice/public'
import { STAGE_SCORE } from '../learning-path.constants'
import type { Criteria, PartCriteria, PartScores, StageReport } from '../learning-path.type'
import { averageCriteria, averageOf } from './focus.util'

export const PARTS: readonly PartKind[] = [1, 2, 3]

export const perPart = <T>(valueOf: (part: PartKind) => T): Record<PartKind, T> => ({
  1: valueOf(1),
  2: valueOf(2),
  3: valueOf(3)
})

export const criteriaByPart = (answers: ScoredAnswerDto[]): PartCriteria =>
  perPart((part) => averageCriteria(answers.filter((answer) => answer.part === part)))

/**
 * The answers that show how the learner does now: the ones since the given time, and older ones for a part that has
 * too few. `latest` holds one answer for each question, the newest first.
 */
export const practiceAnswers = <T extends ScoredAnswerDto>(latest: T[], since: Date): T[] =>
  PARTS.flatMap((part) => {
    const ofPart = latest.filter((answer) => answer.part === part)
    const recent = ofPart.filter((answer) => answer.submittedAt >= since)
    return recent.length >= STAGE_SCORE.minQuestions ? recent : ofPart.slice(0, STAGE_SCORE.minQuestions)
  })

const blend = (practice: number | null, test: number | null): number | null => {
  if (practice === null || test === null) return practice ?? test
  return (1 - STAGE_SCORE.testShare) * practice + STAGE_SCORE.testShare * test
}

/** 70% practice and 30% test. A part or criterion that only one of them has takes that one (AC10). */
export const stageScores = (practice: PartCriteria, test: PartCriteria | null): PartCriteria =>
  perPart(
    (part) =>
      Object.fromEntries(
        CRITERIA.map((criterion) => [criterion, blend(practice[part][criterion], test?.[part][criterion] ?? null)])
      ) as Criteria
  )

const averageOfCriteria = (criteria: Criteria): number | null => averageOf(CRITERIA.map((item) => criteria[item]))

export const partScores = (scores: PartCriteria): PartScores => perPart((part) => averageOfCriteria(scores[part]))

/** Each part counts the same, however many of its questions were answered. */
export const criterionScores = (scores: PartCriteria): Criteria =>
  Object.fromEntries(
    CRITERIA.map((criterion) => [criterion, averageOf(PARTS.map((part) => scores[part][criterion]))])
  ) as Criteria

export const weakestCriterion = (criteria: Criteria): Criterion | null =>
  CRITERIA.reduce<Criterion | null>((low, item) => {
    const value = criteria[item]
    if (value === null) return low
    return low === null || value < criteria[low]! ? item : low
  }, null)

/** The criterion that rose most from practice to the test, null when none did. */
export const mostGrown = (practice: Criteria, test: Criteria): Criterion | null => {
  const riseOf = (item: Criterion) => {
    const [before, after] = [practice[item], test[item]]
    return before === null || after === null ? 0 : after - before
  }
  const best = CRITERIA.reduce((top, item) => (riseOf(item) > riseOf(top) ? item : top))
  return riseOf(best) > 0 ? best : null
}

const ROUNDING = 1e-9

/** One decimal, never rounded up: 5.46 must not look like a reached 5.5. */
const downToTenth = (value: number): number => Math.floor(value * 10 + ROUNDING) / 10

/** The answers behind the practice average: one for each question since the stage before began. */
export const recentAnswers = <T extends ScoredAnswerDto>(latest: T[], since: Date | null): T[] =>
  since ? latest.filter((answer) => answer.submittedAt >= since) : latest

const averageOfParts = (scoreOf: (part: PartKind) => number | null): number | null => {
  const average = averageOf(PARTS.map(scoreOf))
  return average === null ? null : downToTenth(average)
}

/** The practice average that the page shows until a stage has a score (AC36). */
export const practiceAverage = (latest: ScoredAnswerDto[], since: Date): number | null => {
  const scores = partScores(criteriaByPart(recentAnswers(latest, since)))
  return averageOfParts((part) => scores[part])
}

/** The score of a finished stage, which opens the milestone test. Null when a part was never scored (AC27). */
export const stageScoreOf = ({ parts }: Pick<StageReport, 'parts'>): number | null => {
  const scores = perPart((part) => {
    const found = parts.find((item) => item.part === part)
    return found ? blend(found.practice, found.test) : null
  })
  return PARTS.some((part) => scores[part] === null) ? null : averageOfParts((part) => scores[part])
}
