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

export const ATTEMPT_ALLOWED_FROM: Record<AttemptStatus, readonly AttemptStatus[]> = {
  [ATTEMPT_STATUS.PENDING]: [],
  [ATTEMPT_STATUS.SCORING]: [ATTEMPT_STATUS.PENDING],
  [ATTEMPT_STATUS.DONE]: [ATTEMPT_STATUS.SCORING],
  [ATTEMPT_STATUS.FAILED]: [ATTEMPT_STATUS.PENDING, ATTEMPT_STATUS.SCORING]
}

export const LEADERBOARD_SIZE = 10
export const IDEMPOTENCY_KEY_MAX = 128
