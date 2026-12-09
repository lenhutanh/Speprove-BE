import { InferSchemaType, model, models, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'

const topicSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: {
    type: String,
    required: true,
    trim: true
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  status: {
    type: Number,
    required: true,
    default: 1
  }
})

topicSchema.index({ status: 1 })

export type TopicType = InferSchemaType<typeof topicSchema> & {
  _id: Types.ObjectId
}

export const Topic = models.Topic || model<TopicType>('Topic', topicSchema)
