import z from 'zod'
import type { PricingType } from './pricing.constants'
import { updatePricingSchema } from './pricing.validation'

export type PricingKey = { type: PricingType; part: number | null }

export type UpdatePricingBodyType = z.infer<typeof updatePricingSchema>['body']
