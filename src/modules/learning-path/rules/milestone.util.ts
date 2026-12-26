import {
  BAND,
  BLOCK_MINUTES,
  BLOCKS_PER_SESSION,
  HOURS_PER_HALF_BAND,
  MILESTONE_MIN_WEEKS,
  Pace
} from '../learning-path.constants'
import type { CurrentMilestone, Goal, Milestone, PathState, Schedule, StageScore } from '../learning-path.type'
import { addWeeks } from './day.util'

export const FIRST_STAGE = 1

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

/**
 * Free once a stage that ended after the last test reaches the milestone, also when a later one is weaker (AC27). After
 * a try another test can be bought at any time (AC28). Time opens nothing, and there is no deadline.
 */
export const milestoneOffer = (path: PathState, stageScores: StageScore[]): { isPaid: boolean } | null => {
  const { current, milestones, step, lastTestStep } = path
  const isOpen = milestones.some(({ band, passedAt }) => band === current?.band && !passedAt)
  if (!current || current.isMaintenance || !step || !isOpen) return null

  const from = lastTestStep ?? FIRST_STAGE
  const isReached = stageScores.some(({ number, score }) => number >= from && score !== null && score >= current.band)
  if (isReached) return { isPaid: false }
  return current.triedInStep === null ? null : { isPaid: true }
}
