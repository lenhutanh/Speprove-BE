import type { ScoredAnswerDto } from '~/modules/practice/public'
import {
  BAND,
  BLOCK_MINUTES,
  BLOCKS_PER_SESSION,
  HOURS_PER_HALF_BAND,
  MILESTONE_MIN_WEEKS,
  Pace
} from '../learning-path.constants'
import type { CurrentMilestone, Goal, Milestone, PathState, Schedule } from '../learning-path.type'
import { addWeeks } from './day.util'
import { practiceAverage } from './score.util'

const FIRST_STAGE = 1

export const minutesPerSession = (pace: Pace): number => BLOCKS_PER_SESSION[pace] * BLOCK_MINUTES

export const weeksToGainHalfBand = (fromBand: number, { studyDays, pace }: Schedule): number => {
  const { hours } = HOURS_PER_HALF_BAND.find((row) => fromBand <= row.upTo) ?? HOURS_PER_HALF_BAND[0]
  const minutesPerWeek = studyDays.length * minutesPerSession(pace)
  return Math.max(MILESTONE_MIN_WEEKS, Math.ceil((hours * 60) / minutesPerWeek))
}

/** Every half band above `from`, up to and with `to`. */
export const bandsBetween = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, Math.round((to - from) / BAND.STEP)) }, (_, index) => from + (index + 1) * BAND.STEP)

export const listMilestones = (level: number, targetBand: number, schedule: Schedule): Milestone[] =>
  bandsBetween(level, targetBand).map((band) => ({
    band,
    weeks: weeksToGainHalfBand(band - BAND.STEP, schedule),
    passedAt: null
  }))

type PlannedPath = { milestones: Milestone[]; current: Pick<CurrentMilestone, 'startedAt'> | null }

/** The bands whose planned time ends before the exam. Without an exam date all of them do. */
export const bandsBeforeExam = ({ milestones, current }: PlannedPath, exam: Goal['examDate'], today: string) => {
  const open = milestones.filter((milestone) => !milestone.passedAt)
  if (!exam || !current) return open.map((milestone) => milestone.band)

  let end = current.startedAt
  return open.flatMap(({ band, weeks }) => {
    end = addWeeks(end, weeks)
    if (end < today) end = today
    return end <= exam ? [band] : []
  })
}

/** Null when the target is reached before the exam, else the highest band that is. */
export const tightness = (
  path: PlannedPath,
  exam: Goal['examDate'],
  today: string
): { reachableBand: number | null } | null => {
  const reachable = bandsBeforeExam(path, exam, today)
  const open = path.milestones.filter((milestone) => !milestone.passedAt)
  return reachable.length < open.length ? { reachableBand: reachable.at(-1) ?? null } : null
}

/** Early for a fast learner: after a whole stage, when the newest scores already reach the band (AC27). */
const opensEarly = ({ current, step, lastTestStep }: PathState, latest: ScoredAnswerDto[]): boolean => {
  if (!current || !step || step.number <= (lastTestStep ?? FIRST_STAGE)) return false
  const { average, isReliable } = practiceAverage(latest, step.scoresFrom)
  return isReliable && average! >= current.band
}

/**
 * The first test of a milestone, and one after each finished stage, are free. Another one in the same stage is paid
 * (AC27, AC28). An open test stays open until it is taken: there is no deadline.
 */
export const milestoneOffer = (
  path: PathState,
  latest: ScoredAnswerDto[],
  today: string
): { isPaid: boolean } | null => {
  const { current, milestones, studyDays, pace, step } = path
  const plan = milestones.find(({ band, passedAt }) => band === current?.band && !passedAt)
  if (!current || current.isMaintenance || !step || !plan) return null
  if (current.triedInStep !== null) return { isPaid: step.number <= current.triedInStep }

  const minutesNeeded = Math.ceil((plan.weeks * studyDays.length) / 2) * minutesPerSession(pace)
  const isDue = today >= addWeeks(current.startedAt, plan.weeks - 1) && current.minutesDone >= minutesNeeded
  return isDue || opensEarly(path, latest) ? { isPaid: false } : null
}
