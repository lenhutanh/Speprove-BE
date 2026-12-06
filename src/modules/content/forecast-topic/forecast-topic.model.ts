import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'

const forecastTopicSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  forecastId: {
    type: Schema.Types.ObjectId,
    ref: 'Forecast',
    required: true
  },
  topicId: {
    type: Schema.Types.ObjectId,
    ref: 'Topic',
    required: true
  },
  order: {
    type: Number,
    default: 0
  }
})

forecastTopicSchema.index({ forecastId: 1, topicId: 1 }, { unique: true })

export type ForecastTopicType = InferSchemaType<typeof forecastTopicSchema> & {
  _id: Types.ObjectId
}

export const ForecastTopic = models.ForecastTopic || model<ForecastTopicType>('ForecastTopic', forecastTopicSchema)
