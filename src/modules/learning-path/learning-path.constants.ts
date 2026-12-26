import { CONTENT_DIFFICULTY, ContentDifficulty, PartKind } from '~/modules/content/public'

export const LEARNING_PATH_TOKENS = {
  ILearningPathRepository: Symbol('ILearningPathRepository'),
  ILearningWeekRepository: Symbol('ILearningWeekRepository'),
  ILearningStageRepository: Symbol('ILearningStageRepository')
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

// REDO, VOCAB and MOCK only live in weeks that were built before the stages had a plan
export const TASK_TYPE = { ANSWER: 'ANSWER', REVIEW: 'REVIEW', REDO: 'REDO', VOCAB: 'VOCAB', MOCK: 'MOCK' } as const
export type TaskType = (typeof TASK_TYPE)[keyof typeof TASK_TYPE]

// MIXED is a starter session, or one that was built before the stages had a plan
export const SESSION_KIND = {
  PART_1: 'PART_1',
  PART_2: 'PART_2',
  PART_3: 'PART_3',
  REVIEW: 'REVIEW',
  MINI_TEST: 'MINI_TEST',
  MIXED: 'MIXED'
} as const
export type SessionKind = (typeof SESSION_KIND)[keyof typeof SESSION_KIND]

export const MILESTONE_STATE = { PASSED: 'PASSED', CURRENT: 'CURRENT', LATER: 'LATER' } as const
export type MilestoneState = (typeof MILESTONE_STATE)[keyof typeof MILESTONE_STATE]

// FAILED only lives in paths of the time when a failed answer still ended a test
export const TEST_OUTCOME = { COUNTED: 'COUNTED', FAILED: 'FAILED', SILENT: 'SILENT' } as const
export type TestOutcome = (typeof TEST_OUTCOME)[keyof typeof TEST_OUTCOME]

export const TEST_STATE = {
  AVAILABLE: 'AVAILABLE',
  IN_PROGRESS: 'IN_PROGRESS',
  SCORING: 'SCORING',
  /** Some answers could not be scored and wait for a new recording */
  RETRY: 'RETRY',
  SILENT: 'SILENT'
} as const
export type TestState = (typeof TEST_STATE)[keyof typeof TEST_STATE]

export const NEWS_TYPE = {
  STEP_DONE: 'STEP_DONE',
  MILESTONE_PASSED: 'MILESTONE_PASSED',
  /** A stage ended with many missed sessions: the schedule may be too dense */
  MANY_MISSED: 'MANY_MISSED'
} as const
export type NewsType = (typeof NEWS_TYPE)[keyof typeof NEWS_TYPE]

export const STOP_STATE = { DONE: 'DONE', NEXT: 'NEXT', LATER: 'LATER' } as const
export type StopState = (typeof STOP_STATE)[keyof typeof STOP_STATE]

export const DAY_STATE = { DONE: 'DONE', NEXT: 'NEXT', WAITING: 'WAITING' } as const
export type DayState = (typeof DAY_STATE)[keyof typeof DAY_STATE]

export const SESSION_STATE = { DONE: 'DONE', STARTED: 'STARTED', MISSED: 'MISSED', OPEN: 'OPEN' } as const
export type SessionState = (typeof SESSION_STATE)[keyof typeof SESSION_STATE]

/** A stage pays once for its sessions and once for its test. MILESTONE is for each band a test reaches. */
export const REWARD_POINTS = { STAGE_SESSIONS: 10, STAGE_TEST: 10, MILESTONE: 50, MILESTONE_TEST_MAX: 100 } as const

export const ENCOURAGEMENT = { NEAR_MILESTONE: 'NEAR_MILESTONE', LAST_SESSION: 'LAST_SESSION' } as const
export type Encouragement = (typeof ENCOURAGEMENT)[keyof typeof ENCOURAGEMENT]
/** How far below the milestone the practice average is still called near. */
export const NEAR_MILESTONE = 0.3

export const BAND = { MIN: 1, MAX: 9, STEP: 0.5 } as const

export const BLOCK_MINUTES = 15
export const BLOCKS_PER_SESSION: Record<Pace, number> = { LIGHT: 1, NORMAL: 2, FAST: 3 }

export const DAYS_PER_WEEK = 7
export const STUDY_DAYS = { MIN: 3, MAX: DAYS_PER_WEEK } as const

export const QUESTIONS_PER_SESSION: Record<Pace, Record<PartKind, number>> = {
  LIGHT: { 1: 3, 2: 1, 3: 2 },
  NORMAL: { 1: 4, 2: 1, 3: 3 },
  FAST: { 1: 5, 2: 1, 3: 4 }
}
/** With the time to prepare and to read the result. The time left in a session is for repeats. */
export const MINUTES_PER_QUESTION: Record<PartKind, number> = { 1: 4, 2: 10, 3: 5 }

/** What the learning band decides. The first range that is above the band counts. */
type BandRange = {
  below: number
  /** Minutes of new questions that a stage gives to each part */
  practiceMinutes: Record<PartKind, number>
  /** Questions less in a Part 1 session, because an answer takes longer */
  part1Less: number
  movesToWeakPart: boolean
  difficulties: ContentDifficulty[]
}
const { EASY, MEDIUM, HARD } = CONTENT_DIFFICULTY
export const BAND_RANGES: readonly BandRange[] = [
  { below: 5, practiceMinutes: { 1: 45, 2: 20, 3: 15 }, part1Less: 1, movesToWeakPart: false, difficulties: [EASY] },
  {
    below: 7,
    practiceMinutes: { 1: 30, 2: 30, 3: 30 },
    part1Less: 0,
    movesToWeakPart: false,
    difficulties: [EASY, MEDIUM]
  },
  {
    below: Infinity,
    practiceMinutes: { 1: 30, 2: 30, 3: 30 },
    part1Less: 0,
    movesToWeakPart: true,
    difficulties: [MEDIUM, HARD]
  }
]

/** The distance between the strongest and the weakest part that moves a session. */
export const MIN_GAP = 0.5
export const SESSIONS_PER_REVIEW = 4

/** Days until a question comes back, after it was spoken on one, two, and three or more days of the stage. */
export const REVIEW_INTERVALS = [1, 3, 7] as const

/** The page shows the first questions. More are looked up, because a hidden one is left out. */
export const REVIEW_ON_PAGE = { shown: 3, candidates: 20 } as const

export const REVIEW_SIZES: Record<Pace, { questions: number; cueCards: number }> = {
  LIGHT: { questions: 3, cueCards: 0 },
  NORMAL: { questions: 4, cueCards: 1 },
  FAST: { questions: 4, cueCards: 1 }
}

export const MINI_TEST_SIZE = { part1: 3, part2: 1, part3: 2 } as const

export const THEMES_PER_STAGE = 3

export const STAGE_SCORE = { testShare: 0.3, minQuestions: 2 } as const

// Speaking hours to gain half a band, by the band it starts from (docs/specs/learning-path/requirements.md, 2.2.4)
export const HOURS_PER_HALF_BAND = [
  { upTo: 5, hours: 15 },
  { upTo: 6.5, hours: 17 },
  { upTo: BAND.MAX, hours: 30 }
] as const
export const MILESTONE_MIN_WEEKS = 4

export const EXAM_MONTH_DAYS = 30

/** How many questions a suggestion of another band needs. */
export const RECENT_ANSWERS = 10
export const BAND_GAP_TO_SUGGEST = 1

// The answers that are enough to estimate a level without the placement test, in the order they are asked
export const LEVEL_SAMPLE_PARTS: readonly PartKind[] = [1, 1, 1, 2, 3]
export const LEVEL_SAMPLE_DAYS = 30
export const STARTER_ANSWER_MINUTES = 5

export const SILENT_TESTS_MAX = 3
export const NEWS_MAX = 10
export const MANY_MISSED_FROM = 3
export const PROGRESS_WEEKS = 12

/** Full hours in Vietnam. */
export const REMINDER_HOUR = { MIN: 6, MAX: 22, DEFAULT: 19 } as const

/** Days without an answer before the first and the last reminder of a break. */
export const BREAK_DAYS = { FIRST: 3, LAST: 7 } as const
export const BREAK_REMINDERS_MAX = 2
export const EXAM_REMINDER_DAYS: readonly number[] = [30, 7]

export const REMINDER_KIND = {
  EXAM: 'EXAM',
  MILESTONE_TEST: 'MILESTONE_TEST',
  BREAK: 'BREAK',
  SESSION: 'SESSION'
} as const

export const REMINDER_JOB = {
  EVERY_HOUR: '0 * * * *',
  PAGE: 100,
  KEEP_COMPLETED_JOBS: 10,
  KEEP_FAILED_JOBS: 50
} as const

export const LEARNING_PATH_MESSAGES = {
  SURVEY_FIRST: 'Answer the survey first',
  NO_TEST_OPEN: 'This test is not open for you now',
  PRICE_CHANGED: 'The price of this test has changed',
  BAND_TOO_LOW: 'The band cannot be lower than the one your tests have measured',
  NO_REPORT: 'This test has no report',
  SESSION_NOT_OPEN: 'This session is not open',
  SESSION_NEEDS_ANSWERS: 'This session ends when its questions are answered',
  CHANGED_MEANWHILE: 'Your learning path has just changed, try again'
} as const
