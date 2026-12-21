import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import {
  CREDIT_BASE_RATE,
  CREDIT_PACKAGE_LIMITS,
  CREDIT_PACKAGE_STATUS,
  CreditPackageStatus
} from './credit-package.constants'

const creditPackageSchema = createBaseSchema({
  amount: {
    type: Number,
    required: true,
    min: CREDIT_PACKAGE_LIMITS.AMOUNT_MIN,
    max: CREDIT_PACKAGE_LIMITS.AMOUNT_MAX,
    validate: (value: number) => Number.isInteger(value) && value % CREDIT_BASE_RATE === 0
  },
  bonusPercent: {
    type: Number,
    required: true,
    default: 0,
    min: 0,
    max: CREDIT_PACKAGE_LIMITS.BONUS_PERCENT_MAX,
    validate: Number.isInteger
  },
  points: {
    type: Number,
    required: true,
    min: CREDIT_PACKAGE_LIMITS.POINTS_MIN,
    max: CREDIT_PACKAGE_LIMITS.POINTS_MAX,
    validate: Number.isInteger
  },
  status: {
    type: String,
    enum: Object.values(CREDIT_PACKAGE_STATUS),
    required: true,
    default: CREDIT_PACKAGE_STATUS.DRAFT as CreditPackageStatus
  }
})

creditPackageSchema.index({ amount: 1 }, { unique: true })
creditPackageSchema.index({ status: 1, amount: 1 })

export type CreditPackageType = mongoose.InferSchemaType<typeof creditPackageSchema> & {
  _id: mongoose.Types.ObjectId
}

export const CreditPackage =
  mongoose.models.CreditPackage || mongoose.model<CreditPackageType>('CreditPackage', creditPackageSchema)
