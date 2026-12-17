// type only: loading billing here would create an import cycle
import type { PricingAction } from '~/modules/billing/public'

export const PRACTICE_PRICING_ACTION: Record<number, PricingAction> = {
  1: 'PRACTICE_PART_1',
  2: 'PRACTICE_PART_2',
  3: 'PRACTICE_PART_3'
}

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
