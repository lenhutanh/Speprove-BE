import mongoose from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'

const creditPackageSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  amount: { type: Number, required: true },
  points: { type: Number, required: true },
  isActive: { type: Boolean, default: true }
})

export type CreditPackageType = mongoose.InferSchemaType<typeof creditPackageSchema> & {
  _id: mongoose.Types.ObjectId
}

export const CreditPackage =
  mongoose.models.CreditPackage || mongoose.model<CreditPackageType>('CreditPackage', creditPackageSchema)
