import type { LevelTestKind, MockTestKind } from '~/modules/practice/public'
import type { PartKind } from '~/modules/content/public'
import type {
  DayState,
  LevelSource,
  MilestoneState,
  NewsType,
  Pace,
  PathStage,
  SessionState,
  TaskType,
  TestState,
  WeekKind
} from './learning-path.constants'
import type { Criteria, Focus, Goal, PassedMilestone, Schedule, TaskResult } from './learning-path.type'
import type { RoadStop } from './rules/road.util'

export type PathTaskDto = {
  id: string
  type: TaskType
  part: PartKind
  points: number
  done: boolean
  /** An answer was sent and waits for its score, so the learner does not pay for it twice */
  scoring: boolean
  wordCount: number
  question: {
    id: string
    unitId: string | null
    forecastQuestionId: string | null
    forecastSlug: string | null
    content: string
  } | null
  mockType: MockTestKind | null
  attemptId: string | null
  mockTestId: string | null
  result: TaskResult | null
  /** Only for a repeat: the answer it is compared with */
  first: { attemptId: string; result: TaskResult } | null
}

export type PathSessionDto = { order: number; date: string; minutes: number; points: number; tasks: PathTaskDto[] }

export type PathLevelDto = {
  overall: number
  source: LevelSource
  /** The half band that holds the measured average. Null for a band that the learner entered. */
  from: number | null
  to: number | null
  criteria: Criteria | null
}

export type PathWeekDto = {
  startDate: string
  endDate: string
  sessionsDone: number
  sessionsPlanned: number
  focus: Focus | null
  days: { date: string; state: DayState }[]
}

/** `session` is known for a finished stop, so its results can be looked at again. */
export type PathStopDto = RoadStop & { session: PathSessionDto | null }

export type LearningPathDto = {
  stage: PathStage
  goal: (Goal & Schedule) | null
  level: PathLevelDto | null
  levelHint: { suggested: number } | null
  starter: { parts: { part: PartKind; done: boolean }[] } | null
  test: { kind: LevelTestKind; state: TestState; mockTestId: string | null } | null
  session: PathSessionDto | null
  week: PathWeekDto | null
  step: { number: number; sessionsDone: number; sessionsPlanned: number; reward: number; stops: PathStopDto[] } | null
  journey: { milestones: { band: number; weeks: number; state: MilestoneState; reward: number }[] } | null
  tight: { reachableBand: number | null } | null
  news: { key: string; type: NewsType; points: number; at: Date; passed: PassedMilestone | null }[]
  balance: number
}

export type PaceOptionDto = {
  pace: Pace
  minutes: number
  byDays: Record<string, { credits: number; weeks: number; totalWeeks: number | null }>
}

export type ProgressWeekDto = {
  /** 1 is the first week of the path */
  number: number
  startDate: string
  /** Null in a week without a scored answer */
  criteria: Criteria | null
  speechRateWpm: number | null
  pausesPerMinute: number | null
}

export type ProgressDto = {
  tests: { id: string; kind: LevelTestKind; overall: number; at: Date }[]
  /** The average of the last 10 scored answers */
  recent: { answers: number; criteria: Criteria } | null
  weeks: ProgressWeekDto[]
}

export type WeekHistoryDto = {
  id: string
  kind: WeekKind
  /** Null for a starter week, which comes before the first week of the path */
  number: number | null
  startDate: string
  endDate: string
  band: number | null
  focus: Focus | null
  sessions: (PathSessionDto & { state: SessionState })[]
}

export type StartedTestDto = { mockTestId: string }
