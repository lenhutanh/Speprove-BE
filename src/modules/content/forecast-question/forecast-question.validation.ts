import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { PART2_CATEGORY, PART_KIND } from '../question/question.constants'
import { PART_GROUP } from '../forecast/forecast.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

export const FORECAST_QUESTION_LIST = defineList({
  pagination: 'offset',
  filters: {
    forecastId: objectIdSchema,
    forecastTopicId: objectIdSchema.optional(),
    part: z.nativeEnum(PART_GROUP).optional(),
    category: z.nativeEnum(PART2_CATEGORY).optional()
  },
  searchable: ['q.content'],
  defaultSort: { field: 'order', order: 'asc' }
})

export const forecastQuestionQuerySchema = FORECAST_QUESTION_LIST.requestSchema

export const importQuestionsSchema = createBodySchema({
  forecastId: objectIdSchema,
  part: z.nativeEnum(PART_KIND),
  questionIds: z.array(objectIdSchema),
  forecastTopicId: objectIdSchema.optional()
})
