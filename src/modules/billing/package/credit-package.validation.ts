import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'

export const createCreditPackageSchema = createBodySchema({
  amount: z.number().int().min(1000),
  points: z.number().int().min(1)
})

export const CREDIT_PACKAGE_LIST = defineList({
  pagination: 'none',
  cap: 50,
  defaultSort: { field: 'amount', order: 'asc' }
})
