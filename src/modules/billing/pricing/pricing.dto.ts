import type { PricingType } from './pricing.constants'

export type PricingRuleResponseDto = {
  id: string
  type: PricingType
  part: number | null
  points: number
}
