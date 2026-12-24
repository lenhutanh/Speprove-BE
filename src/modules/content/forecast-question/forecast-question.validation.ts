import { FORECAST_LIMITS, FORECAST_MESSAGES } from '../forecast/forecast.constants'
import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'
import { PART2_CATEGORY, PART_KIND } from '../question/question.constants'
import { duplicateIndexes, objectIdSchema } from '~/core/utils/validators.util'

export const FORECAST_QUESTION_LIST = defineList({
  pagination: 'offset',
  filters: {
    forecastId: objectIdSchema,
    forecastTopicId: objectIdSchema.optional(),
    part: z.coerce
      .number()
      .pipe(z.union([z.literal(PART_KIND.ONE), z.literal(PART_KIND.TWO), z.literal(PART_KIND.THREE)]))
      .optional(),
    parentId: objectIdSchema.optional(),
    category: z.enum(PART2_CATEGORY).optional(),
    difficulty: z.enum(CONTENT_DIFFICULTY).optional()
  },
  searchable: ['q.content'],
  defaultSort: { field: 'order', order: 'asc' }
})

export const forecastQuestionQuerySchema = FORECAST_QUESTION_LIST.requestSchema.superRefine(({ query }, ctx) => {
  if (query.part === PART_KIND.THREE && !query.parentId) {
    ctx.addIssue({ code: 'custom', path: ['query', 'parentId'], message: FORECAST_MESSAGES.CUE_CARD_REQUIRED })
  }
})

export const importQuestionsSchema = createBodySchema({
  forecastId: objectIdSchema,
  part: z.enum(PART_KIND),
  questionIds: z
    .array(objectIdSchema)
    .min(1)
    .max(FORECAST_LIMITS.CUE_CARDS_MAX)
    .superRefine((ids, ctx) => {
      for (const index of duplicateIndexes(ids, (id) => id)) {
        ctx.addIssue({ code: 'custom', path: [index], message: FORECAST_MESSAGES.DUPLICATE_QUESTION })
      }
    }),
  forecastTopicId: objectIdSchema.optional()
}).superRefine(({ body }, ctx) => {
  if (body.part === PART_KIND.ONE && !body.forecastTopicId) {
    ctx.addIssue({ code: 'custom', path: ['body', 'forecastTopicId'], message: FORECAST_MESSAGES.TOPIC_REQUIRED })
  }
})
