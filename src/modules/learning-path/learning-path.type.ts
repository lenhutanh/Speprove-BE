import type { z } from 'zod'
import type { PartKind } from '~/modules/content/public'
import type { Criterion, LevelTestKind, MockTestKind } from '~/modules/practice/public'
import type { LevelSource, NewsType, Pace, PathPhase, TaskType, TestOutcome, WeekKind } from './learning-path.constants'
import type { paceOptionsSchema, saveGoalSchema, weekQuerySchema } from './learning-path.validation'

export type SaveGoalBodyType = z.infer<typeof saveGoalSchema>['body']
export type WeekQueryType = z.infer<typeof weekQuerySchema>['query']
export type PaceOptionsQueryType = z.infer<typeof paceOptionsSchema>['query']

export type Schedule = { studyDays: number[]; pace: Pace }

export type Goal = { targetBand: number; examDate: string | null }

export type Criteria = Record<Criterion, number | null>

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
  waitFrom: string | null
  minutesDone: number
  sessionsDone: number
}

export type PathStep = { id: string; number: number; sessionsPlanned: number; sessionsDone: number }

export type PassedMilestone = {
  from: number
  to: number
  weeks: number
  sessions: number
  criterion: Criterion | null
}

export type PathNews = { key: string; type: NewsType; points: number; at: Date; passed: PassedMilestone | null }

/** 50 credits for a milestone test that reached a band for the first time. */
export type MilestoneReward = { testId: string; band: number }

export type PathState = Schedule & {
  phase: PathPhase
  builtFor: Goal
  level: Level | null
  startDate: string
  milestones: Milestone[]
  current: CurrentMilestone | null
  step: PathStep
  activeTestId: string | null
  lastTest: { id: string; kind: LevelTestKind; outcome: TestOutcome; at: Date } | null
  placementDone: boolean
  silentTests: number
  rewardedBands: number[]
  news: PathNews[]
}

export type Focus = { criterion: Criterion; part: PartKind; average: number }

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
  result: TaskResult | null
  doneAt: Date | null
}

export type PathSession = {
  order: number
  date: string
  minutes: number
  builtAt: Date
  doneAt: Date | null
  tasks: PathTask[]
}

export type WeekState = {
  kind: WeekKind
  startDate: string
  band: number | null
  focus: Focus | null
  sessions: PathSession[]
}

export type PartPrices = Record<PartKind, number>
export type PathPrices = { practice: PartPrices; mock: PartPrices }
