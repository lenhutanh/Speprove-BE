import { z } from 'zod'
import {
  createUnionSchema,
  idParamSchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { duplicateIndexes, objectIdSchema } from '~/core/utils/validators.util'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'
import { themeFilterSchema, themeSlugSchema } from '../theme/theme.validation'
import { PART2_CATEGORY, PART_KIND, QUESTION_LIMITS, QUESTION_MESSAGES, QUESTION_STATUS } from './question.constants'
import { normalizeQuestionContent } from './question.util'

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
    difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
    themeId: objectIdSchema.nullable().optional(),
    bulletPoints: bulletPointsSchema.default([])
  }),
  z.object({
    ...commonFields,
    part: z.literal(PART_KIND.THREE),
    parentId: objectIdSchema
  })
])

const importContentsSchema = z
  .array(questionContentSchema)
  .min(1)
  .max(QUESTION_LIMITS.IMPORT_MAX)
  .superRefine((contents, ctx) => {
    for (const index of duplicateIndexes(contents, normalizeQuestionContent)) {
      ctx.addIssue({ code: 'custom', path: [index], message: QUESTION_MESSAGES.IMPORT_DUPLICATE })
    }
  })

const importCueCardsSchema = z
  .array(
    z.object({
      content: questionContentSchema,
      category: z.enum(PART2_CATEGORY),
      difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
      theme: themeSlugSchema.optional(),
      bulletPoints: bulletPointsSchema.default([])
    })
  )
  .min(1)
  .max(QUESTION_LIMITS.IMPORT_MAX)
  .superRefine((cueCards, ctx) => {
    for (const index of duplicateIndexes(
      cueCards.map((cueCard) => cueCard.content),
      normalizeQuestionContent
    )) {
      ctx.addIssue({ code: 'custom', path: [index, 'content'], message: QUESTION_MESSAGES.IMPORT_DUPLICATE })
    }
  })

export const importQuestionsSchema = createUnionSchema(
  z.discriminatedUnion('part', [
    z.object({ part: z.literal(PART_KIND.ONE), topicId: objectIdSchema, contents: importContentsSchema }),
    z.object({ part: z.literal(PART_KIND.TWO), cueCards: importCueCardsSchema }),
    z.object({ part: z.literal(PART_KIND.THREE), parentId: objectIdSchema, contents: importContentsSchema })
  ])
)

export const activateDraftsSchema = createUnionSchema(
  z.discriminatedUnion('part', [
    z.object({ part: z.literal(PART_KIND.ONE), topicId: objectIdSchema }),
    z.object({ part: z.literal(PART_KIND.THREE), parentId: objectIdSchema })
  ])
)

export const createQuestionSchema = createUnionSchema(questionBodySchema)

const questionChanges = updateBodySchema({
  content: questionContentSchema.optional(),
  category: z.enum(PART2_CATEGORY).optional(),
  difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
  themeId: objectIdSchema.nullable().optional(),
  bulletPoints: bulletPointsSchema.optional(),
  topicId: objectIdSchema.optional(),
  parentId: objectIdSchema.optional()
})

export const updateQuestionSchema = questionChanges.extend({
  body: questionChanges.shape.body.refine((body) => Object.keys(body).length > 0, 'Send a field to change')
})

export const updateQuestionStatusSchema = updateBodySchema({
  status: z.enum([QUESTION_STATUS.ACTIVE, QUESTION_STATUS.INACTIVE])
})

export const QUESTION_LIST = defineList({
  pagination: 'offset',
  filters: {
    part: z.coerce.number().int().min(PART_KIND.ONE).max(PART_KIND.THREE).optional(),
    topicId: objectIdSchema.optional(),
    parentId: objectIdSchema.optional(),
    category: z.enum(PART2_CATEGORY).optional(),
    difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
    themeId: themeFilterSchema.optional(),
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
