import {
  BAND,
  BLOCK_MINUTES,
  BLOCKS_PER_SESSION,
  HOURS_PER_HALF_BAND,
  MILESTONE_MIN_WEEKS,
  Pace
} from '../learning-path.constants'
import type { Goal, Milestone, PathState, Schedule } from '../learning-path.type'
import { addWeeks } from './day.util'

export const minutesPerSession = (pace: Pace): number => BLOCKS_PER_SESSION[pace] * BLOCK_MINUTES

export const weeksToGainHalfBand = (fromBand: number, { studyDays, pace }: Schedule): number => {
  const { hours } = HOURS_PER_HALF_BAND.find((row) => fromBand <= row.upTo) ?? HOURS_PER_HALF_BAND[0]
  const minutesPerWeek = studyDays.length * minutesPerSession(pace)
  return Math.max(MILESTONE_MIN_WEEKS, Math.ceil((hours * 60) / minutesPerWeek))
}

export const weeksToWait = (milestoneWeeks: number): number =>
  Math.max(MILESTONE_MIN_WEEKS, Math.ceil(milestoneWeeks / 2))

export const listMilestones = (level: number, targetBand: number, schedule: Schedule): Milestone[] => {
  const count = Math.max(0, Math.round((targetBand - level) / BAND.STEP))
  return Array.from({ length: count }, (_, index) => {
    const from = level + index * BAND.STEP
    return { band: from + BAND.STEP, weeks: weeksToGainHalfBand(from, schedule), passedAt: null }
  })
}

type PlannedPath = Pick<PathState, 'milestones' | 'current'>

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
