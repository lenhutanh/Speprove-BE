export const ATTEMPT_TOKENS = {
  IAttemptRepository: Symbol('IAttemptRepository')
} as const

export const ATTEMPT_STATUS = {
  PENDING: 'PENDING',
  SCORING: 'SCORING',
  DONE: 'DONE',
  FAILED: 'FAILED'
} as const

export type AttemptStatus = (typeof ATTEMPT_STATUS)[keyof typeof ATTEMPT_STATUS]

export const ATTEMPT_KIND = {
  PRACTICE: 'PRACTICE',
  MOCK_TEST: 'MOCK_TEST',
  LEVEL_TEST: 'LEVEL_TEST'
} as const

export type AttemptKind = (typeof ATTEMPT_KIND)[keyof typeof ATTEMPT_KIND]

export const ATTEMPT_ALLOWED_FROM: Record<AttemptStatus, readonly AttemptStatus[]> = {
  // Only an answer of a level test can be recorded again
  [ATTEMPT_STATUS.PENDING]: [ATTEMPT_STATUS.FAILED],
  [ATTEMPT_STATUS.SCORING]: [ATTEMPT_STATUS.PENDING],
  [ATTEMPT_STATUS.DONE]: [ATTEMPT_STATUS.SCORING],
  [ATTEMPT_STATUS.FAILED]: [ATTEMPT_STATUS.PENDING, ATTEMPT_STATUS.SCORING]
}

export const LEADERBOARD_SIZE = 10
export const IDEMPOTENCY_KEY_MAX = 128

export const FAILURE_STREAK = { MIN: 5, READ: 100 } as const

export const CONTENT_STATS = { ROWS: 5, MIN_SCORED: 10 } as const

export const LEARNER_LEVELS = [
  { level: 'below_4', below: 4 },
  { level: '4_to_4_5', below: 5 },
  { level: '5_to_5_5', below: 6 },
  { level: '6_to_6_5', below: 7 },
  { level: '7_to_7_5', below: 8 },
  { level: 'from_8', below: Infinity }
] as const

export type LearnerLevel = (typeof LEARNER_LEVELS)[number]['level']
