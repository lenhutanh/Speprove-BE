import z from 'zod'
import { updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'
import { CREDIT_BASE_RATE, CREDIT_PACKAGE_LIMITS, CREDIT_PACKAGE_STATUS } from './credit-package.constants'

const packageFields = {
  amount: z
    .number()
    .int()
    .min(CREDIT_PACKAGE_LIMITS.AMOUNT_MIN)
    .max(CREDIT_PACKAGE_LIMITS.AMOUNT_MAX)
    .refine((value) => value % CREDIT_BASE_RATE === 0, {
      message: `Amount must be a multiple of ${CREDIT_BASE_RATE}`
    }),
  bonusPercent: z.number().int().min(0).max(CREDIT_PACKAGE_LIMITS.BONUS_PERCENT_MAX)
}

export const createCreditPackageSchema = z.object({ body: z.object(packageFields).strict() })

export const updateCreditPackageSchema = z.object({
  params: z.object({ id: objectIdSchema }),
  body: z.object(packageFields).strict()
})

export const updateCreditPackageStatusSchema = updateBodySchema({
  status: z.enum([CREDIT_PACKAGE_STATUS.ACTIVE, CREDIT_PACKAGE_STATUS.INACTIVE])
})

export const CREDIT_PACKAGE_LIST = defineList({
  pagination: 'none',
  cap: 100,
  defaultSort: { field: 'amount', order: 'asc' }
})
