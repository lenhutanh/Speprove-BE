import type { z } from 'zod'
import type { PartKind, ThemeRefDto } from '~/modules/content/public'
import type { Criterion, LevelTestKind, MockTestKind } from '~/modules/practice/public'
import type {
  LevelSource,
  NewsType,
  Pace,
  PathPhase,
  SessionKind,
  TaskType,
  TestOutcome,
  WeekKind
} from './learning-path.constants'
import type {
  paceOptionsSchema,
  reviewQuerySchema,
  saveGoalSchema,
  startTestSchema,
  weekQuerySchema
} from './learning-path.validation'

export type SaveGoalBodyType = z.infer<typeof saveGoalSchema>['body']
export type ReviewQueryType = z.infer<typeof reviewQuerySchema>['query']
export type WeekQueryType = z.infer<typeof weekQuerySchema>['query']
export type StartTestBodyType = z.infer<typeof startTestSchema>['body']
export type PaceOptionsQueryType = z.infer<typeof paceOptionsSchema>['query']

export type Schedule = { studyDays: number[]; pace: Pace }

export type Goal = { targetBand: number; examDate: string | null }

export type Criteria = Record<Criterion, number | null>

export type PartCounts = Record<PartKind, number>
export type PartScores = Record<PartKind, number | null>
export type PartCriteria = Record<PartKind, Criteria>

export type Level = Criteria & {
  overall: number
  average: number | null
  source: LevelSource
  at: Date
}

export type Milestone = { band: number; weeks: number; passedAt: Date | null }

export type CurrentMilestone = {
  band: number
  isMaintenance: boolean
  startedAt: string
  /** The stage in which the last milestone test did not pass */
  triedInStep: number | null
  minutesDone: number
  sessionsDone: number
}

/** `part` is null when no session moved to a weak part, `criterion` when there was no score yet. */
export type StageFocus = { part: PartKind | null; criterion: Criterion | null }

/** The stage. Its sessions are done in the order of `plan`, so `sessionsDone` is also the place in it. */
export type PathStep = {
  id: string
  number: number
  plan: SessionKind[]
  sessionsPlanned: number
  sessionsDone: number
  themes: ThemeRefDto[]
  focus: StageFocus
  startedAt: Date
  /** The start of the stage before, for the scores that open a milestone test early */
  scoresFrom: Date
  missed: number
  sessionsRewarded: boolean
  testRewardId: string
  miniTestId: string | null
  /** The test that closed the Mini test of this stage */
  testDoneBy: string | null
}

export type StageReport = {
  parts: { part: PartKind; practice: number | null; test: number | null }[]
  grown: Criterion | null
  weak: Criterion | null
  next: StageFocus
  points: number
}

/** A finished stage. `report` is null when it had no test. */
export type StageState = Pick<PathStep, 'number' | 'themes' | 'plan' | 'focus' | 'startedAt'> & {
  endedAt: Date
  testId: string | null
  report: StageReport | null
}

/** What a finished stage tells the milestone test and the page. */
export type StageScore = { number: number; score: number | null; testId: string | null }

export type PassedMilestone = {
  from: number
  to: number
  weeks: number
  sessions: number
  criterion: Criterion | null
}

export type PathNews = { key: string; type: NewsType; points: number; at: Date; passed: PassedMilestone | null }

/** For a milestone test that reached bands for the first time. */
export type MilestoneReward = { testId: string; band: number; points: number }

export type ReminderSetting = { isOn: boolean; hour: number }

export type PathReminder = ReminderSetting & {
  /** Sent since the learner was last active. After the last one nothing is sent until the next answer */
  breakReminders: number
  /** The stage in which the learner was told that the milestone test is open */
  testToldInStep: number | null
}

export type PathState = Schedule & {
  phase: PathPhase
  builtFor: Goal
  level: Level | null
  /** The highest band of a placement or milestone test */
  measuredBand: number | null
  startDate: string
  milestones: Milestone[]
  current: CurrentMilestone | null
  /** Null in the starter phase */
  step: PathStep | null
  learnedThemeIds: string[]
  themeRound: number
  paidTryLeft: boolean
  /** The stage in which the last milestone test was completed */
  lastTestStep: number | null
  activeTestId: string | null
  /** The open test was paid for, so the learner gets another one when it does not count */
  activeTestPaid: boolean
  lastTest: { id: string; kind: LevelTestKind; outcome: TestOutcome; at: Date } | null
  placementDone: boolean
  silentTests: number
  rewardedBands: number[]
  news: PathNews[]
  reminder: PathReminder
}

export type TaskResult = Criteria & { overall: number | null }

export type PlannedTask = {
  type: TaskType
  part: PartKind
  unitId: string | null
  questionId: string | null
  forecastQuestionId: string | null
  forecastSlug: string | null
  content: string | null
  wordCount: number
  mockType: MockTestKind | null
}

export type PathTask = PlannedTask & {
  id: string
  attemptId: string | null
  mockTestId: string | null
  /** Only for a review: the answer it is compared with */
  before: { attemptId: string; result: TaskResult } | null
  result: TaskResult | null
  doneAt: Date | null
}

export type PathSession = {
  id: string
  kind: SessionKind
  stepId: string | null
  /** The place in the stage */
  number: number | null
  order: number
  date: string
  minutes: number
  /** Null until the session opens and gets its questions */
  builtAt: Date | null
  doneAt: Date | null
  tasks: PathTask[]
}

export type WeekState = {
  kind: WeekKind
  startDate: string
  band: number | null
  focus: StageFocus | null
  sessions: PathSession[]
}

export type PartPrices = Record<PartKind, number>
export type PathPrices = { practice: PartPrices; mock: PartPrices; fullTest: number }
