import type { Criterion, LevelTestKind, MockTestKind } from '~/modules/practice/public'
import type { PartKind, ThemeRefDto } from '~/modules/content/public'
import type {
  DayState,
  LevelSource,
  MilestoneState,
  NewsType,
  Pace,
  PathStage,
  SessionKind,
  SessionState,
  TaskType,
  TestState,
  WeekKind
} from './learning-path.constants'
import type { Criteria, Goal, PassedMilestone, Schedule, StageFocus, TaskResult } from './learning-path.type'
import type { RoadStop } from './rules/road.util'

export type PathQuestionDto = {
  id: string
  unitId: string | null
  forecastQuestionId: string | null
  forecastSlug: string | null
  content: string
}

export type PathTaskDto = {
  id: string
  type: TaskType
  part: PartKind
  points: number
  done: boolean
  /** An answer was sent and waits for its score, so the learner does not pay for it twice */
  scoring: boolean
  wordCount: number
  question: PathQuestionDto | null
  mockType: MockTestKind | null
  attemptId: string | null
  mockTestId: string | null
  result: TaskResult | null
  /** Only for a review or a repeat: the answer it is compared with */
  first: { attemptId: string; result: TaskResult } | null
}

export type PathSessionDto = {
  /** Null in a week that was saved before sessions had an id */
  id: string | null
  kind: SessionKind
  /** The place in the stage. Null in the starter week and in older weeks */
  number: number | null
  order: number
  date: string
  minutes: number
  points: number
  tasks: PathTaskDto[]
}

/** A learned question that is worth repeating. */
export type ReviewItemDto = {
  question: PathQuestionDto
  part: PartKind
  band: number
  attemptId: string
  improve: { criterion: Criterion; text: string | null } | null
  spokenAt: Date
}

export type PathStepDto = {
  number: number
  sessionsDone: number
  sessionsPlanned: number
  themes: ThemeRefDto[]
  focus: StageFocus
  rewards: { sessions: number; test: number }
  stops: PathStopDto[]
}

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
  focus: StageFocus | null
  days: { date: string; kind: SessionKind; state: DayState }[]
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
  /** The stage. Null in the starter phase */
  step: PathStepDto | null
  /** "Nên ôn": the first questions of the list */
  review: ReviewItemDto[]
  /** One question of the last session of today that is worth repeating */
  repeat: ReviewItemDto | null
  journey: { milestones: { band: number; weeks: number; state: MilestoneState; reward: number }[] } | null
  tight: { reachableBand: number | null } | null
  news: { key: string; type: NewsType; points: number; at: Date; passed: PassedMilestone | null }[]
  balance: number
}

export type PaceOptionDto = {
  pace: Pace
  minutes: number
  /** `credits`: what an average week costs, for the page that sells credits */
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
  focus: StageFocus | null
  sessions: (PathSessionDto & { state: SessionState })[]
}

export type StartedTestDto = { mockTestId: string }
