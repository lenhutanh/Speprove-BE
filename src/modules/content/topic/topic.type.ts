import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import {
  createTopicSchema,
  importTopicsSchema,
  TOPIC_LIST,
  updateTopicSchema
} from '~/modules/content/topic/topic.validation'

export type CreateTopicBodyType = z.infer<typeof createTopicSchema>['body']
export type ImportTopicsBodyType = z.infer<typeof importTopicsSchema>['body']
export type UpdateTopicBodyType = z.infer<typeof updateTopicSchema>['body']
export type TopicsQueryType = ListQuery<typeof TOPIC_LIST>
