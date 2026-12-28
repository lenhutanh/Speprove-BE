import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'
import { TOPIC_LIMITS, TOPIC_STATUS } from './topic.constants'

const topicSchema = createBaseSchema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: TOPIC_LIMITS.NAME_MIN,
    maxlength: TOPIC_LIMITS.NAME_MAX
  },
  slug: {
    type: String,
    required: true,
    unique: true,
    trim: true
  },
  status: {
    type: String,
    enum: Object.values(TOPIC_STATUS),
    required: true,
    default: TOPIC_STATUS.ACTIVE
  },
  difficulty: {
    type: String,
    enum: Object.values(CONTENT_DIFFICULTY),
    default: CONTENT_DIFFICULTY.MEDIUM
  },
  themeId: {
    type: Schema.Types.ObjectId,
    ref: 'Theme',
    default: null
  }
})

topicSchema.index({ status: 1 })

export type TopicType = InferSchemaType<typeof topicSchema> & {
  _id: Types.ObjectId
}

export const Topic = models.Topic || model<TopicType>('Topic', topicSchema)
