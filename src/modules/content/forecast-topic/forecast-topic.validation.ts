import { listQuerySchema } from '~/core/persistence/base.validation'
import { objectIdSchema } from '~/core/utils/validators.util'

export const forecastTopicQuerySchema = listQuerySchema({
  forecastId: objectIdSchema,
  topicId: objectIdSchema.optional()
})
