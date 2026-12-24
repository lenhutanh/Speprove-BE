import { vietnamDate } from '~/core/utils/period.util'
import type { ScoredAnswerDto } from '~/modules/practice/public'
import {
  BAND,
  BLOCK_MINUTES,
  BLOCKS_PER_SESSION,
  HOURS_PER_HALF_BAND,
  MILESTONE_MIN_WEEKS,
  Pace,
  RECENT_ANSWERS,
  TEST_OUTCOME
} from '../learning-path.constants'
import type { Goal, Milestone, PathState, Schedule } from '../learning-path.type'
import { addWeeks, startOfDay } from './day.util'
import { averageBand } from './focus.util'

export const minutesPerSession = (pace: Pace): number => BLOCKS_PER_SESSION[pace] * BLOCK_MINUTES

export const weeksToGainHalfBand = (fromBand: number, { studyDays, pace }: Schedule): number => {
  const { hours } = HOURS_PER_HALF_BAND.find((row) => fromBand <= row.upTo) ?? HOURS_PER_HALF_BAND[0]
  const minutesPerWeek = studyDays.length * minutesPerSession(pace)
  return Math.max(MILESTONE_MIN_WEEKS, Math.ceil((hours * 60) / minutesPerWeek))
}

export const weeksToWait = (milestoneWeeks: number): number =>
  Math.max(MILESTONE_MIN_WEEKS, Math.ceil(milestoneWeeks / 2))

/** Every half band above `from`, up to and with `to`. */
export const bandsBetween = (from: number, to: number): number[] =>
  Array.from({ length: Math.max(0, Math.round((to - from) / BAND.STEP)) }, (_, index) => from + (index + 1) * BAND.STEP)

export const listMilestones = (level: number, targetBand: number, schedule: Schedule): Milestone[] =>
  bandsBetween(level, targetBand).map((band) => ({
    band,
    weeks: weeksToGainHalfBand(band - BAND.STEP, schedule),
    passedAt: null
  }))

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

/** Early for a fast learner: the last answers of the milestone already reach its band. */
const opensEarly = ({ current, lastTest, startDate }: PathState, recentAnswers: ScoredAnswerDto[], today: string) => {
  if (!current) return false
  const lastCounted = lastTest?.outcome === TEST_OUTCOME.COUNTED ? lastTest.at : null
  const restFrom = lastCounted ? vietnamDate(lastCounted) : startDate
  if (today < addWeeks(restFrom, MILESTONE_MIN_WEEKS)) return false

  const since = Math.max(startOfDay(current.startedAt).getTime(), lastCounted?.getTime() ?? 0)
  const answers = recentAnswers.filter((answer) => answer.submittedAt.getTime() >= since)
  return answers.length >= RECENT_ANSWERS && averageBand(answers)! >= current.band
}

/** The rules are in design 2.4.1. An open test stays open until it is taken: there is no deadline. */
export const isMilestoneTestOpen = (path: PathState, recentAnswers: ScoredAnswerDto[], today: string): boolean => {
  const { current, milestones, studyDays, pace } = path
  const plan = milestones.find(({ band, passedAt }) => band === current?.band && !passedAt)
  if (!current || current.isMaintenance || !plan) return false

  const period = current.waitFrom ? weeksToWait(plan.weeks) : plan.weeks
  const opensOn = current.waitFrom ? addWeeks(current.waitFrom, period) : addWeeks(current.startedAt, period - 1)
  const minutesNeeded = Math.ceil((period * studyDays.length) / 2) * minutesPerSession(pace)
  const isDue = today >= opensOn && current.minutesDone >= minutesNeeded
  return isDue || opensEarly(path, recentAnswers, today)
}
