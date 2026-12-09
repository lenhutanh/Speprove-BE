import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { CREDIT_PACKAGE_LIMITS } from './credit-package.constants'

export const createCreditPackageSchema = createBodySchema({
  amount: z.number().int().min(CREDIT_PACKAGE_LIMITS.AMOUNT_MIN).max(CREDIT_PACKAGE_LIMITS.AMOUNT_MAX),
  points: z.number().int().min(CREDIT_PACKAGE_LIMITS.POINTS_MIN).max(CREDIT_PACKAGE_LIMITS.POINTS_MAX)
})

export const CREDIT_PACKAGE_LIST = defineList({
  pagination: 'none',
  cap: 50,
  defaultSort: { field: 'amount', order: 'asc' }
})
