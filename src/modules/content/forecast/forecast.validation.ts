import { z } from 'zod'
import { createBodySchema, idParamSchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { FORECAST_LIMITS, FORECAST_MESSAGES, FORECAST_STATUS, latestForecastYear } from './forecast.constants'
import { generateSlug } from '~/modules/content/slugify.util'
import { normalizeQuestionContent } from '~/modules/content/question/question.util'
import { duplicateIndexes, objectIdSchema } from '~/core/utils/validators.util'
import { PART2_CATEGORY } from '~/modules/content/question/question.constants'
import { CONTENT_DIFFICULTY } from '~/modules/content/content-difficulty.constants'
import { bulletPointsSchema, questionContentSchema } from '~/modules/content/question/question.validation'
import { themeSlugSchema } from '~/modules/content/theme/theme.validation'
import { topicNameSchema } from '~/modules/content/topic/topic.validation'

const nameSchema = z.string().trim().min(FORECAST_LIMITS.NAME_MIN).max(FORECAST_LIMITS.NAME_MAX)
const descriptionSchema = z.string().max(FORECAST_LIMITS.DESCRIPTION_MAX)
const yearSchema = z
  .number()
  .int()
  .min(FORECAST_LIMITS.YEAR_MIN)
  .refine((year) => year <= latestForecastYear())
const quarterSchema = z.number().int().min(FORECAST_LIMITS.QUARTER_MIN).max(FORECAST_LIMITS.QUARTER_MAX)

const yearFilterSchema = z.coerce
  .number()
  .int()
  .min(FORECAST_LIMITS.YEAR_MIN)
  .refine((year) => year <= latestForecastYear())
  .optional()

export const createForecastSchema = createBodySchema({
  description: descriptionSchema.optional(),
  thumbnailId: objectIdSchema.optional(),
  quarter: quarterSchema,
  year: yearSchema
})

export const updateForecastSchema = updateBodySchema({
  name: nameSchema.optional(),
  description: descriptionSchema.optional(),
  thumbnailId: objectIdSchema.nullable().optional(),
  quarter: quarterSchema.optional(),
  year: yearSchema.optional()
})

export const setForecastStatusSchema = updateBodySchema({
  status: z.enum(FORECAST_STATUS)
})

export const FORECAST_LIST = defineList({
  pagination: 'offset',
  filters: {
    year: yearFilterSchema
  },
  searchable: ['name'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const forecastQuerySchema = FORECAST_LIST.requestSchema

export const FORECAST_ADMIN_LIST = defineList({
  pagination: 'offset',
  filters: {
    status: z.enum(FORECAST_STATUS).optional(),
    year: yearFilterSchema
  },
  searchable: ['name'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const forecastAdminQuerySchema = FORECAST_ADMIN_LIST.requestSchema

export const importTopicsSchema = createBodySchema({
  topics: z
    .array(objectIdSchema)
    .min(1)
    .max(FORECAST_LIMITS.TOPICS_MAX)
    .superRefine((ids, ctx) => {
      for (const index of duplicateIndexes(ids, (id) => id)) {
        ctx.addIssue({ code: 'custom', path: [index], message: FORECAST_MESSAGES.DUPLICATE_TOPIC })
      }
    })
}).extend(idParamSchema.shape)

export const importForecastSchema = createBodySchema({
  quarter: quarterSchema,
  year: yearSchema,
  part1: z
    .array(
      z.object({
        topicName: topicNameSchema,
        difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
        theme: themeSlugSchema.optional(),
        questions: z
          .array(questionContentSchema)
          .min(FORECAST_LIMITS.QUESTIONS_PER_TOPIC_MIN)
          .max(FORECAST_LIMITS.QUESTIONS_PER_TOPIC_MAX)
      })
    )
    .max(FORECAST_LIMITS.TOPICS_MAX)
    .default([]),
  part23: z
    .array(
      z.object({
        cueCard: questionContentSchema,
        category: z.enum(PART2_CATEGORY),
        difficulty: z.enum(CONTENT_DIFFICULTY).optional(),
        theme: themeSlugSchema.optional(),
        bullets: bulletPointsSchema.default([]),
        part3Questions: z
          .array(questionContentSchema)
          .min(FORECAST_LIMITS.PART3_PER_CUE_CARD_MIN)
          .max(FORECAST_LIMITS.PART3_PER_CUE_CARD_MAX)
      })
    )
    .max(FORECAST_LIMITS.CUE_CARDS_MAX)
    .default([])
}).superRefine(({ body: { part1, part23 } }, ctx) => {
  const report = (path: (string | number)[], message: string) =>
    ctx.addIssue({ code: 'custom', path: ['body', ...path], message })

  if (part1.length === 0 && part23.length === 0) report([], FORECAST_MESSAGES.EMPTY_IMPORT)

  for (const index of duplicateIndexes(
    part1.map((topic) => topic.topicName),
    generateSlug
  )) {
    report(['part1', index, 'topicName'], FORECAST_MESSAGES.DUPLICATE_TOPIC)
  }
  part1.forEach((topic, topicIndex) => {
    for (const index of duplicateIndexes(topic.questions, normalizeQuestionContent)) {
      report(['part1', topicIndex, 'questions', index], FORECAST_MESSAGES.DUPLICATE_QUESTION)
    }
  })
  for (const index of duplicateIndexes(
    part23.map((card) => card.cueCard),
    normalizeQuestionContent
  )) {
    report(['part23', index, 'cueCard'], FORECAST_MESSAGES.DUPLICATE_QUESTION)
  }
  part23.forEach((card, cardIndex) => {
    for (const index of duplicateIndexes(card.part3Questions, normalizeQuestionContent)) {
      report(['part23', cardIndex, 'part3Questions', index], FORECAST_MESSAGES.DUPLICATE_QUESTION)
    }
  })
})
