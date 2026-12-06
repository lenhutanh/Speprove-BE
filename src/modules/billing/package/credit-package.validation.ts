import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'

export const createCreditPackageSchema = createBodySchema({
  amount: z.number().int().min(1000),
  points: z.number().int().min(1)
})
