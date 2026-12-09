import mongoose from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { CREDIT_PACKAGE_LIMITS } from './credit-package.constants'

const creditPackageSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  amount: {
    type: Number,
    required: true,
    min: CREDIT_PACKAGE_LIMITS.AMOUNT_MIN,
    max: CREDIT_PACKAGE_LIMITS.AMOUNT_MAX,
    validate: Number.isInteger
  },
  points: {
    type: Number,
    required: true,
    min: CREDIT_PACKAGE_LIMITS.POINTS_MIN,
    max: CREDIT_PACKAGE_LIMITS.POINTS_MAX,
    validate: Number.isInteger
  },
  isActive: { type: Boolean, default: true }
})

export type CreditPackageType = mongoose.InferSchemaType<typeof creditPackageSchema> & {
  _id: mongoose.Types.ObjectId
}

export const CreditPackage =
  mongoose.models.CreditPackage || mongoose.model<CreditPackageType>('CreditPackage', creditPackageSchema)
