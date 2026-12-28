import type { Criterion, LevelTestKind, MockTestKind } from '~/modules/practice/public'
import type { PartKind, ThemeRefDto } from '~/modules/content/public'
import type {
  DayState,
  Encouragement,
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
import type {
  Criteria,
  Goal,
  PassedMilestone,
  ReminderSetting,
  Schedule,
  StageFocus,
  StageReport,
  TaskResult
} from './learning-path.type'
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
  /** The topic of Part 1 or the cue card of Part 3. Null for a cue card itself, and in the history of the weeks */
  unitName: string | null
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
  /** Only for the Mini test that is open now */
  test: SessionTestDto | null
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
  /** The test of the stage before, when it has a report */
  lastTestId: string | null
}

export type PathLevelDto = {
  overall: number
  source: LevelSource
  /** The half band that holds the measured average. Null for a band that the learner entered. */
  from: number | null
  to: number | null
  criteria: Criteria | null
  /** The highest band of a placement or milestone test: the learner cannot go below it */
  measured: number | null
  /** The practice average with one decimal */
  practice: number | null
  /** The score of the newest finished stage with one decimal: it opens the milestone test */
  stageScore: number | null
}

/** The Mini test, or in the last 30 days before the exam a full mock test in its place. */
export type SessionTestDto = {
  state: TestState
  mockTestId: string | null
  mock: { type: MockTestKind; points: number } | null
}

export type StageReportDto = StageReport & { stage: number; themes: ThemeRefDto[] }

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
  /** The placement or milestone test, with its price */
  test: { kind: LevelTestKind; state: TestState; mockTestId: string | null; points: number } | null
  session: PathSessionDto | null
  week: PathWeekDto | null
  /** The stage. Null in the starter phase */
  step: PathStepDto | null
  /** "Nên ôn": the first questions of the list */
  review: ReviewItemDto[]
  encouragement: Encouragement | null
  journey: {
    milestones: { band: number; weeks: number; state: MilestoneState; reward: number; passedAt: Date | null }[]
  } | null
  tight: { reachableBand: number | null } | null
  news: { key: string; type: NewsType; points: number; at: Date; passed: PassedMilestone | null }[]
  /** Null before the survey */
  reminder: ReminderSetting | null
  balance: number
}

export type PaceOptionDto = {
  pace: Pace
  minutes: number
  byDays: Record<
    string,
    {
      /** What an average week costs, for the page that sells credits */
      credits: number
      weeks: number
      totalWeeks: number | null
      /** Whether the target is reached before the exam. Null when the band or the target is not known */
      fits: boolean | null
      /** The highest band before the exam, when the target does not fit. Null when not even half a band does */
      reachableBand: number | null
    }
  >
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
  /** The practice average by criterion, from the same questions as the one of the path page */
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
