import { PRICING_SEED } from '~/modules/billing/pricing/pricing.constants'
import { PricingRule } from '~/modules/billing/pricing/pricing.model'

export const seedPricing = () => PricingRule.insertMany(PRICING_SEED.map((rule) => ({ ...rule })))
