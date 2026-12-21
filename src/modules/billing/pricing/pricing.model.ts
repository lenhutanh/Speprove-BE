import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { PRICING_LIMITS, PRICING_TYPE } from './pricing.constants'

const pricingRuleSchema = createBaseSchema({
  type: { type: String, enum: Object.values(PRICING_TYPE), required: true },
  part: {
    type: Number,
    default: null,
    min: PRICING_LIMITS.PART_MIN,
    max: PRICING_LIMITS.PART_MAX,
    validate: { validator: (value: number | null) => value === null || Number.isInteger(value) }
  },
  points: {
    type: Number,
    required: true,
    min: PRICING_LIMITS.POINTS_MIN,
    max: PRICING_LIMITS.POINTS_MAX,
    validate: Number.isInteger
  }
})

pricingRuleSchema.index({ type: 1, part: 1 }, { unique: true })

pricingRuleSchema.pre('validate', function () {
  if (this.type === PRICING_TYPE.PRACTICE && this.part == null) {
    this.invalidate('part', 'A practice price needs a part from 1 to 3')
  }
})

export type PricingRuleType = mongoose.InferSchemaType<typeof pricingRuleSchema> & {
  _id: mongoose.Types.ObjectId
}

export const PricingRule =
  mongoose.models.PricingRule || mongoose.model<PricingRuleType>('PricingRule', pricingRuleSchema)
