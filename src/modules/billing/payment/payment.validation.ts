import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { PAYMENT_METHOD, PaymentMethodType } from './payment.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

export const createPaymentSchema = createBodySchema({
  packageId: objectIdSchema,
  method: z.enum(Object.values(PAYMENT_METHOD) as [PaymentMethodType, ...PaymentMethodType[]])
})
