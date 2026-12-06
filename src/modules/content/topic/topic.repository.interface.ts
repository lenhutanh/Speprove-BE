import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { TopicType } from './topic.model'

export type ITopicRepository = IBaseRepository<TopicType>
