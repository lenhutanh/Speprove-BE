import z from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'
import { PRICING_LIMITS } from './pricing.constants'

export const updatePricingSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z
    .object({
      points: z.number().int().min(PRICING_LIMITS.POINTS_MIN).max(PRICING_LIMITS.POINTS_MAX)
    })
    .strict()
})
