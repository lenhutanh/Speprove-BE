import { PATH_PHASE } from '../learning-path.constants'
import type { CurrentMilestone, Goal, Level, PathState, Schedule } from '../learning-path.type'
import { listMilestones } from './milestone.util'
import { NEW_REMINDER } from './reminder.util'

export const newPath = (schedule: Schedule, goal: Goal, today: string): PathState => ({
  ...schedule,
  phase: PATH_PHASE.STARTER,
  builtFor: goal,
  level: null,
  measuredBand: null,
  startDate: today,
  milestones: [],
  current: null,
  step: null,
  learnedThemeIds: [],
  themeRound: 1,
  paidTryLeft: false,
  lastTestStep: null,
  activeTestId: null,
  activeTestPaid: false,
  lastTest: null,
  placementDone: false,
  silentTests: 0,
  rewardedBands: [],
  news: [],
  reminder: NEW_REMINDER
})

export const isSameGoal = (a: Goal, b: Goal): boolean => a.targetBand === b.targetBand && a.examDate === b.examDate

export const isSameSchedule = (a: Schedule, b: Schedule): boolean =>
  a.pace === b.pace && a.studyDays.join() === b.studyDays.join()

const newMilestone = (band: number, isMaintenance: boolean, today: string): CurrentMilestone => ({
  band,
  isMaintenance,
  startedAt: today,
  triedInStep: null,
  minutesDone: 0,
  sessionsDone: 0
})

type Change = { level: Level | null; goal: Goal; schedule: Schedule; today: string }

/** Computes the milestones again from the current level. The running stage keeps its plan (AC20, AC30). */
export const replan = (path: PathState, { level, goal, schedule, today }: Change): PathState => {
  const base = { ...path, ...schedule, builtFor: goal, level }
  if (!level) return base

  const passed = path.milestones.filter((milestone) => milestone.passedAt && milestone.band <= level.overall)
  const ahead = listMilestones(level.overall, goal.targetBand, schedule)
  const isMaintenance = ahead.length === 0
  const band = ahead[0]?.band ?? level.overall
  const isSameMilestone = path.current?.band === band && path.current.isMaintenance === isMaintenance

  return {
    ...base,
    phase: isMaintenance ? PATH_PHASE.COMPLETED : PATH_PHASE.ACTIVE,
    startDate: path.phase === PATH_PHASE.STARTER ? today : path.startDate,
    milestones: [...passed, ...ahead],
    current: isSameMilestone ? path.current : newMilestone(band, isMaintenance, today)
  }
}
