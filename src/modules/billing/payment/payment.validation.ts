import z from 'zod'
import { createBodySchema, queryParamsSchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { PAYMENT_METHOD, PAYMENT_STATUS, PaymentMethodType } from './payment.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

export const createPaymentSchema = createBodySchema({
  packageId: objectIdSchema,
  method: z.enum(Object.values(PAYMENT_METHOD) as [PaymentMethodType, ...PaymentMethodType[]])
})

const dateTimeSchema = z.iso.datetime({ offset: true }).transform((value) => new Date(value))

const SEARCH_AND_DATES = {
  search: z.string().trim().optional(),
  from: dateTimeSchema.optional(),
  to: dateTimeSchema.optional()
}

const isOrderedRange = ({ query }: { query: { from?: Date; to?: Date } }) =>
  !query.from || !query.to || query.from <= query.to
const RANGE_ISSUE = { path: ['query', 'from'], message: 'from must not be after to' }

export const PAYMENT_LIST = defineList({
  pagination: 'offset',
  filters: { status: z.enum(PAYMENT_STATUS).optional(), ...SEARCH_AND_DATES },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const paymentListSchema = PAYMENT_LIST.requestSchema.refine(isOrderedRange, RANGE_ISSUE)

export const paymentSummarySchema = queryParamsSchema(SEARCH_AND_DATES).refine(isOrderedRange, RANGE_ISSUE)
