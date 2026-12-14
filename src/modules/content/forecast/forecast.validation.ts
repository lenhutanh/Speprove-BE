import { z } from 'zod'
import { createBodySchema, idParamSchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { FORECAST_STATUS } from './forecast.constants'
import { objectIdSchema } from '~/core/utils/validators.util'
import { PART2_CATEGORY } from '~/modules/content/question/question.constants'
import { bulletPointsSchema, questionContentSchema } from '~/modules/content/question/question.validation'
import { topicNameSchema } from '~/modules/content/topic/topic.validation'

export const createForecastSchema = createBodySchema({
  description: z.string().optional(),
  thumbnailId: objectIdSchema.optional(),
  quarter: z.number().int().min(1).max(3),
  year: z
    .number()
    .int()
    .min(2020)
    .max(new Date().getFullYear() + 1),
  status: z.nativeEnum(FORECAST_STATUS).optional()
})

export const updateForecastSchema = updateBodySchema({
  name: z.string().optional(),
  description: z.string().optional(),
  thumbnailId: objectIdSchema.optional(),
  quarter: z.number().int().min(1).max(3).optional(),
  year: z.number().int().optional(),
  publishedAt: z.coerce.date().optional(),
  status: z.number().optional()
})

export const FORECAST_LIST = defineList({
  pagination: 'offset',
  filters: { quarter: z.coerce.number().min(1).max(3).optional() },
  searchable: ['name'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const forecastQuerySchema = FORECAST_LIST.requestSchema

export const importTopicsSchema = createBodySchema({
  topics: z.array(objectIdSchema).default([])
}).merge(idParamSchema)

export const importForecastSchema = createBodySchema({
  quarter: z.number().int().min(1).max(3),
  year: z
    .number()
    .int()
    .min(2020)
    .max(new Date().getFullYear() + 2),
  isDefault: z.boolean().optional().default(false),
  part1: z
    .array(
      z.object({
        topicName: topicNameSchema,
        questions: z.array(questionContentSchema)
      })
    )
    .default([]),
  part23: z
    .array(
      z.object({
        cueCard: questionContentSchema,
        category: z.nativeEnum(PART2_CATEGORY),
        bullets: bulletPointsSchema.default([]),
        part3Questions: z.array(questionContentSchema).default([])
      })
    )
    .default([])
})
