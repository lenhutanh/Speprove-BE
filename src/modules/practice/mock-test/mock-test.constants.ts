// type only: loading billing here would create an import cycle
import type { PricingKey } from '~/modules/billing/public'

export const MOCK_TEST_TOKENS = {
  IMockTestRepository: Symbol('IMockTestRepository')
} as const

export const MOCK_TEST_STATUS = {
  NOT_STARTED: 'NOT_STARTED',
  IN_PROGRESS: 'IN_PROGRESS',
  PROCESSING: 'PROCESSING',
  /** Only for a level test: every answer is settled and some could not be scored, so they are recorded again */
  RETRY: 'RETRY',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED'
} as const

export type MockTestStatus = (typeof MOCK_TEST_STATUS)[keyof typeof MOCK_TEST_STATUS]

export const MOCK_TEST_ALLOWED_FROM: Record<MockTestStatus, readonly MockTestStatus[]> = {
  [MOCK_TEST_STATUS.NOT_STARTED]: [],
  [MOCK_TEST_STATUS.IN_PROGRESS]: [MOCK_TEST_STATUS.NOT_STARTED, MOCK_TEST_STATUS.IN_PROGRESS],
  [MOCK_TEST_STATUS.PROCESSING]: [MOCK_TEST_STATUS.NOT_STARTED, MOCK_TEST_STATUS.IN_PROGRESS, MOCK_TEST_STATUS.RETRY],
  [MOCK_TEST_STATUS.RETRY]: [MOCK_TEST_STATUS.PROCESSING],
  [MOCK_TEST_STATUS.COMPLETED]: [MOCK_TEST_STATUS.PROCESSING],
  [MOCK_TEST_STATUS.FAILED]: [MOCK_TEST_STATUS.NOT_STARTED, MOCK_TEST_STATUS.IN_PROGRESS, MOCK_TEST_STATUS.PROCESSING]
}

export const OPEN_MOCK_TEST_STATUSES: readonly MockTestStatus[] = [
  MOCK_TEST_STATUS.NOT_STARTED,
  MOCK_TEST_STATUS.IN_PROGRESS
]

/** The statuses in which a test takes an answer. */
export const ANSWERABLE_MOCK_TEST_STATUSES: readonly MockTestStatus[] = [
  ...OPEN_MOCK_TEST_STATUSES,
  MOCK_TEST_STATUS.RETRY
]

/** A milestone test must be finished in this time, else it starts again with new questions. */
export const MILESTONE_TEST_OPEN_MS = 24 * 60 * 60 * 1000

export const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000

export const MOCK_TEST_TYPE = {
  MOCK_PART_1: 'mock_p1',
  MOCK_PART_2: 'mock_p2',
  MOCK_PART_3: 'mock_p3',
  FULL_TEST: 'full_test'
} as const

export type MockTestKind = (typeof MOCK_TEST_TYPE)[keyof typeof MOCK_TEST_TYPE]

// Free tests of the learning path. They are not in MOCK_TEST_TYPE, so nobody can order one or count it as a mock test
export const LEVEL_TEST_TYPE = {
  PLACEMENT: 'placement',
  MILESTONE: 'milestone',
  /** At the end of a stage, with questions the learner already knows */
  MINI: 'mini'
} as const

export type LevelTestKind = (typeof LEVEL_TEST_TYPE)[keyof typeof LEVEL_TEST_TYPE]

export const isLevelTest = (type: MockTestKind | LevelTestKind): type is LevelTestKind =>
  Object.values<string>(LEVEL_TEST_TYPE).includes(type)

export const MOCK_TEST_PRICING_KEY: Record<string, PricingKey> = {
  [MOCK_TEST_TYPE.MOCK_PART_1]: { type: 'MOCK', part: 1 },
  [MOCK_TEST_TYPE.MOCK_PART_2]: { type: 'MOCK', part: 2 },
  [MOCK_TEST_TYPE.MOCK_PART_3]: { type: 'MOCK', part: 3 },
  [MOCK_TEST_TYPE.FULL_TEST]: { type: 'MOCK', part: null }
}

export const MOCK_TEST_NOTE_MAX = 2000

export const MOCK_TEST_QUESTIONS = { part1Topics: 3, part1PerTopic: 3, part3: 4 }

export const LEVEL_TEST_QUESTIONS = { part1: 3, part3: 2 }

export const MAX_QUESTIONS_PER_MOCK_TEST =
  MOCK_TEST_QUESTIONS.part1Topics * MOCK_TEST_QUESTIONS.part1PerTopic + 1 + MOCK_TEST_QUESTIONS.part3

export const INSTRUCTION_KEYS = {
  PART1_INTRO: 'part1Intro',
  NEW_TOPIC: 'newTopic',
  PART2_INTRO: 'part2Intro',
  PREP_TIME: 'prepTime',
  PART3_INTRO: 'part3Intro',
  WELL_DONE: 'wellDone'
} as const

export type InstructionKey = (typeof INSTRUCTION_KEYS)[keyof typeof INSTRUCTION_KEYS]

export const INSTRUCTION_SCRIPTS = {
  part1Intro: "Now, in this first part, I'd like to ask you some questions about yourself.",
  newTopic: "Let's move on to another topic.",
  part2Intro:
    "Now I'm going to give you a topic and I'd like you to talk about it for one to two minutes. You have one minute to prepare, and you can make some notes if you wish.",
  part3Intro: "We've been talking about this topic. Now I'd like to discuss some more general questions.",
  wellDone: 'Thank you. That is the end of the speaking test.'
}
