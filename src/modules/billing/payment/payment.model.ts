import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { PAYMENT_METHOD, PAYMENT_STATUS } from './payment.constants'

const paymentSchema = createBaseSchema({
  userId: { type: mongoose.Types.ObjectId, ref: 'Account', required: true },
  orderCode: { type: Number, unique: true, required: true },
  externalId: { type: String, required: true },

  packageId: { type: mongoose.Types.ObjectId, ref: 'CreditPackage', required: true },
  amount: { type: Number, required: true },
  points: { type: Number, required: true },

  method: { type: String, enum: Object.values(PAYMENT_METHOD) as [string, ...string[]], required: true },

  status: { type: String, enum: Object.values(PAYMENT_STATUS), default: PAYMENT_STATUS.PENDING },
  expiresAt: { type: Date, required: true },

  qrCode: { type: String, required: true },
  accountName: { type: String, required: true },
  accountNumber: { type: String, required: true },
  bin: { type: String, required: true },
  description: { type: String, required: true },

  paidAt: { type: Date },
  /** Set only while PayOS holds less than the amount */
  amountPaid: { type: Number },
  bankReferences: { type: [String], default: undefined }
})

paymentSchema.index({ userId: 1, createdAt: -1 })
paymentSchema.index({ createdAt: -1, _id: -1 })
paymentSchema.index({ status: 1, expiresAt: 1 })
paymentSchema.index({ status: 1, paidAt: 1, amount: 1 })
paymentSchema.index(
  { userId: 1, packageId: 1, method: 1 },
  { unique: true, partialFilterExpression: { status: PAYMENT_STATUS.PENDING } }
)
paymentSchema.index(
  { bankReferences: 1 },
  { unique: true, partialFilterExpression: { bankReferences: { $exists: true } } }
)

export type PaymentType = mongoose.InferSchemaType<typeof paymentSchema> & {
  _id: mongoose.Types.ObjectId
}

export const Payment = mongoose.models.Payment || mongoose.model<PaymentType>('Payment', paymentSchema)
