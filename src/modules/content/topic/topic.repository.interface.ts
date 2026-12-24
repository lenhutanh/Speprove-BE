import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { TopicType } from './topic.model'

export interface ITopicRepository extends IBaseRepository<TopicType> {
  findBySlugs(slugs: string[]): Promise<Entity<TopicType>[]>
  countActiveQuestions(ids: string[]): Promise<Map<string, number>>
}
