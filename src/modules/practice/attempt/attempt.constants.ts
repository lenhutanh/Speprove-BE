// type only: loading billing here would create an import cycle
import type { PricingAction } from '~/modules/billing/public'

export const PRACTICE_PRICING_ACTION: Record<number, PricingAction> = {
  1: 'PRACTICE_PART_1',
  2: 'PRACTICE_PART_2',
  3: 'PRACTICE_PART_3'
}

export const ATTEMPT_STATUS = {
  PENDING: 0,
  PROCESSING: 1,
  DONE: 2,
  FAILED: 3
} as const

export type AttemptStatus = (typeof ATTEMPT_STATUS)[keyof typeof ATTEMPT_STATUS]

export const ANALYSIS_PROFILE = {
  FAST: 'fast',
  STANDARD: 'standard',
  PREMIUM: 'premium'
} as const

export type AnalysisProfile = (typeof ANALYSIS_PROFILE)[keyof typeof ANALYSIS_PROFILE]
