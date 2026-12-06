import { z } from 'zod'
import { createBodySchema, listQuerySchema, updateBodySchema } from '~/core/persistence/base.validation'

export const createTopicSchema = createBodySchema({
  name: z.string()
})

export const updateTopicSchema = updateBodySchema({
  name: z.string().optional(),
  status: z.number().optional()
})

export const topicFilterSchema = z.object({
  name: z.string().optional()
})

export const getTopicsSchema = listQuerySchema(topicFilterSchema.shape)
