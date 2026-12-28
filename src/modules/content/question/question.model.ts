import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'
import { PART2_CATEGORY, PART_KIND, QUESTION_LIMITS, QUESTION_STATUS } from './question.constants'

const questionSchema = createBaseSchema(
  {
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: QUESTION_LIMITS.CONTENT_MIN,
      maxlength: QUESTION_LIMITS.CONTENT_MAX
    },
    normalizedContent: {
      type: String,
      required: true
    },
    part: {
      type: Number,
      required: true,
      enum: Object.values(PART_KIND)
    },
    status: {
      type: String,
      enum: Object.values(QUESTION_STATUS),
      required: true,
      default: QUESTION_STATUS.ACTIVE
    },
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      required: function (this: { part: number }) {
        return this.part === PART_KIND.ONE
      },
      index: true,
      sparse: true
    }
  },
  { discriminatorKey: 'part' }
)

questionSchema.index({ part: 1, status: 1 })
questionSchema.index({ part: 1, topicId: 1, parentId: 1, normalizedContent: 1 }, { unique: true })

export const Question = models.Question || model('Question', questionSchema)

export const Part1Question =
  Question.discriminators?.[PART_KIND.ONE] || Question.discriminator(PART_KIND.ONE, new Schema({}))

const part2Schema = new Schema({
  category: {
    type: String,
    enum: Object.values(PART2_CATEGORY),
    required: true,
    index: true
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
  },

  bulletPoints: {
    type: [
      {
        type: String,
        trim: true,
        minlength: QUESTION_LIMITS.BULLET_MIN,
        maxlength: QUESTION_LIMITS.BULLET_MAX
      }
    ],
    validate: (value: string[]) => value.length <= QUESTION_LIMITS.BULLETS_MAX
  }
})

export const Part2Question =
  Question.discriminators?.[PART_KIND.TWO] || Question.discriminator(PART_KIND.TWO, part2Schema)

const part3Schema = new Schema({
  parentId: {
    type: Schema.Types.ObjectId,
    ref: 'Question',
    required: true,
    index: true
  }
})

export const Part3Question =
  Question.discriminators?.[PART_KIND.THREE] || Question.discriminator(PART_KIND.THREE, part3Schema)

export type QuestionType = InferSchemaType<typeof questionSchema> & {
  _id: Types.ObjectId
}

export type Part2QuestionType = QuestionType & InferSchemaType<typeof part2Schema>

export type Part3QuestionType = QuestionType & InferSchemaType<typeof part3Schema>
