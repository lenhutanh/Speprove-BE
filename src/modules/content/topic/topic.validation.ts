import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'

export const createTopicSchema = createBodySchema({
  name: z.string()
})

export const updateTopicSchema = updateBodySchema({
  name: z.string().optional(),
  status: z.number().optional()
})

export const TOPIC_LIST = defineList({
  pagination: 'offset',
  searchable: ['name'],
  sortable: ['createdAt', 'name'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getTopicsSchema = TOPIC_LIST.requestSchema
