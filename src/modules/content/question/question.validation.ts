import { z } from 'zod'
import {
  createUnionSchema,
  idParamSchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'
import { PART2_CATEGORY, PART_KIND, QUESTION_LIMITS, QUESTION_STATUS } from './question.constants'

export const questionContentSchema = z.string().trim().min(QUESTION_LIMITS.CONTENT_MIN).max(QUESTION_LIMITS.CONTENT_MAX)

export const bulletPointsSchema = z
  .array(z.string().trim().min(QUESTION_LIMITS.BULLET_MIN).max(QUESTION_LIMITS.BULLET_MAX))
  .max(QUESTION_LIMITS.BULLETS_MAX)

const commonFields = {
  content: questionContentSchema
}

export const questionBodySchema = z.discriminatedUnion('part', [
  z.object({
    ...commonFields,
    part: z.literal(PART_KIND.ONE),
    topicId: objectIdSchema
  }),
  z.object({
    ...commonFields,
    part: z.literal(PART_KIND.TWO),
    category: z.enum(PART2_CATEGORY),
    bulletPoints: bulletPointsSchema.default([])
  }),
  z.object({
    ...commonFields,
    part: z.literal(PART_KIND.THREE),
    parentId: objectIdSchema
  })
])

export const createQuestionSchema = createUnionSchema(questionBodySchema)

const questionChanges = updateBodySchema({
  content: questionContentSchema.optional(),
  category: z.enum(PART2_CATEGORY).optional(),
  bulletPoints: bulletPointsSchema.optional()
})

export const updateQuestionSchema = questionChanges.extend({
  body: questionChanges.shape.body.refine((body) => Object.keys(body).length > 0, 'Send a field to change')
})

export const updateQuestionStatusSchema = updateBodySchema({
  status: z.enum(QUESTION_STATUS)
})

export const QUESTION_LIST = defineList({
  pagination: 'offset',
  filters: {
    part: z.coerce.number().int().min(PART_KIND.ONE).max(PART_KIND.THREE).optional(),
    topicId: objectIdSchema.optional(),
    parentId: objectIdSchema.optional(),
    category: z.enum(PART2_CATEGORY).optional(),
    status: z.enum(QUESTION_STATUS).optional()
  },
  searchable: ['content'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getQuestionsSchema = QUESTION_LIST.requestSchema

export const getQuestionAudioSchema = queryParamsSchema({
  voiceId: objectIdSchema
}).merge(idParamSchema)
