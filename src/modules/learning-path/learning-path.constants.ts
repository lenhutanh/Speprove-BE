import { MOCK_TEST_TYPE, MockTestKind } from '~/modules/practice/public'
import type { PartKind } from '~/modules/content/public'

export const LEARNING_PATH_TOKENS = {
  ILearningPathRepository: Symbol('ILearningPathRepository'),
  ILearningWeekRepository: Symbol('ILearningWeekRepository')
} as const

export const PACE = { LIGHT: 'LIGHT', NORMAL: 'NORMAL', FAST: 'FAST' } as const
export type Pace = (typeof PACE)[keyof typeof PACE]

export const PATH_PHASE = { STARTER: 'STARTER', ACTIVE: 'ACTIVE', COMPLETED: 'COMPLETED' } as const
export type PathPhase = (typeof PATH_PHASE)[keyof typeof PATH_PHASE]

export const PATH_STAGE = { SURVEY: 'SURVEY', ...PATH_PHASE, PAUSED: 'PAUSED' } as const
export type PathStage = (typeof PATH_STAGE)[keyof typeof PATH_STAGE]

export const LEVEL_SOURCE = {
  ENTERED: 'ENTERED',
  PLACEMENT: 'PLACEMENT',
  SAMPLE: 'SAMPLE',
  MILESTONE: 'MILESTONE'
} as const
export type LevelSource = (typeof LEVEL_SOURCE)[keyof typeof LEVEL_SOURCE]

export const WEEK_KIND = { STARTER: 'STARTER', PATH: 'PATH' } as const
export type WeekKind = (typeof WEEK_KIND)[keyof typeof WEEK_KIND]

export const TASK_TYPE = { ANSWER: 'ANSWER', REDO: 'REDO', VOCAB: 'VOCAB', MOCK: 'MOCK' } as const
export type TaskType = (typeof TASK_TYPE)[keyof typeof TASK_TYPE]

export const MILESTONE_STATE = { PASSED: 'PASSED', CURRENT: 'CURRENT', LATER: 'LATER' } as const
export type MilestoneState = (typeof MILESTONE_STATE)[keyof typeof MILESTONE_STATE]

export const TEST_OUTCOME = { COUNTED: 'COUNTED', FAILED: 'FAILED', SILENT: 'SILENT' } as const
export type TestOutcome = (typeof TEST_OUTCOME)[keyof typeof TEST_OUTCOME]

export const TEST_STATE = {
  AVAILABLE: 'AVAILABLE',
  IN_PROGRESS: 'IN_PROGRESS',
  SCORING: 'SCORING',
  FAILED: 'FAILED',
  SILENT: 'SILENT'
} as const
export type TestState = (typeof TEST_STATE)[keyof typeof TEST_STATE]

export const NEWS_TYPE = { STEP_DONE: 'STEP_DONE', MILESTONE_PASSED: 'MILESTONE_PASSED' } as const
export type NewsType = (typeof NEWS_TYPE)[keyof typeof NEWS_TYPE]

export const STOP_STATE = { DONE: 'DONE', NEXT: 'NEXT', LATER: 'LATER' } as const
export type StopState = (typeof STOP_STATE)[keyof typeof STOP_STATE]

export const DAY_STATE = { DONE: 'DONE', NEXT: 'NEXT', WAITING: 'WAITING' } as const
export type DayState = (typeof DAY_STATE)[keyof typeof DAY_STATE]

export const SESSION_STATE = { DONE: 'DONE', STARTED: 'STARTED', MISSED: 'MISSED', OPEN: 'OPEN' } as const
export type SessionState = (typeof SESSION_STATE)[keyof typeof SESSION_STATE]

export const REWARD_POINTS = { STEP: 20, MILESTONE: 50 } as const

export const BAND = { MIN: 1, MAX: 9, STEP: 0.5 } as const

export const BLOCK_MINUTES = 15
export const BLOCKS_PER_SESSION: Record<Pace, number> = { LIGHT: 1, NORMAL: 2, FAST: 3 }

export const DAYS_PER_WEEK = 7
export const STUDY_DAYS = { MIN: 3, MAX: DAYS_PER_WEEK } as const
export const WEEKS_PER_STEP = 2

// Speaking hours to gain half a band, by the band it starts from (docs/specs/learning-path/requirements.md, 2.2.4)
export const HOURS_PER_HALF_BAND = [
  { upTo: 5, hours: 15 },
  { upTo: 6.5, hours: 17 },
  { upTo: BAND.MAX, hours: 30 }
] as const
export const MILESTONE_MIN_WEEKS = 4

export const EXAM_MONTH_DAYS = 30

export const RECENT_ANSWERS = 10
export const FOCUS_WEEKS_MAX = 2
export const BAND_GAP_TO_SUGGEST = 1

// The answers that are enough to estimate a level without the placement test, in the order they are asked
export const LEVEL_SAMPLE_PARTS: readonly PartKind[] = [1, 1, 1, 2, 3]
export const LEVEL_SAMPLE_DAYS = 30
export const STARTER_ANSWER_MINUTES = 5

export const SILENT_TESTS_MAX = 3
export const NEWS_MAX = 10
export const PROGRESS_WEEKS = 12

export const MOCK_TYPE_BY_PART: Record<PartKind, MockTestKind> = {
  1: MOCK_TEST_TYPE.MOCK_PART_1,
  2: MOCK_TEST_TYPE.MOCK_PART_2,
  3: MOCK_TEST_TYPE.MOCK_PART_3
}

export const LEARNING_PATH_MESSAGES = {
  SURVEY_FIRST: 'Answer the survey before taking a test',
  NO_TEST_OPEN: 'No free test is open for you now',
  TASK_NOT_FOUND: 'This task is not in your current week',
  TASK_NOT_VOCABULARY: 'Only a vocabulary task can be marked as done',
  CHANGED_MEANWHILE: 'Your learning path has just changed, try again'
} as const
