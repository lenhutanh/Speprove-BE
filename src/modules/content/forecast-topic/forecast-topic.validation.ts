import { z } from 'zod'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'
import { CONTENT_DIFFICULTY } from '../content-difficulty.constants'

export const FORECAST_TOPIC_LIST = defineList({
  pagination: 'offset',
  filters: {
    forecastId: objectIdSchema,
    topicId: objectIdSchema.optional(),
    difficulty: z.enum(CONTENT_DIFFICULTY).optional()
  },
  searchable: ['topicId.name'],
  sortable: ['order'],
  defaultSort: { field: 'order', order: 'asc' }
})

export const forecastTopicQuerySchema = FORECAST_TOPIC_LIST.requestSchema
