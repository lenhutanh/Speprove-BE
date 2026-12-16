import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { TOPIC_LIMITS, TOPIC_STATUS } from './topic.constants'

export const topicNameSchema = z.string().trim().min(TOPIC_LIMITS.NAME_MIN).max(TOPIC_LIMITS.NAME_MAX)

export const createTopicSchema = createBodySchema({
  name: topicNameSchema
})

export const updateTopicSchema = updateBodySchema({
  name: topicNameSchema
})

export const updateTopicStatusSchema = updateBodySchema({
  status: z.enum(TOPIC_STATUS)
})

export const TOPIC_LIST = defineList({
  pagination: 'offset',
  filters: { status: z.enum(TOPIC_STATUS).optional() },
  searchable: ['name'],
  sortable: ['createdAt', 'name'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getTopicsSchema = TOPIC_LIST.requestSchema
