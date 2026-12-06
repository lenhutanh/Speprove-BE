import { defineList } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'

export const FORECAST_TOPIC_LIST = defineList({
  pagination: 'offset',
  filters: { forecastId: objectIdSchema, topicId: objectIdSchema.optional() },
  searchable: ['topicId.name'],
  sortable: ['order'],
  defaultSort: { field: 'order', order: 'asc' }
})

export const forecastTopicQuerySchema = FORECAST_TOPIC_LIST.requestSchema
