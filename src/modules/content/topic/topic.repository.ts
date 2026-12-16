import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity, toEntity } from '~/core/persistence/entity.util'
import { Topic, TopicType } from './topic.model'
import { ITopicRepository } from './topic.repository.interface'

export class TopicRepository extends BaseRepository<TopicType> implements ITopicRepository {
  constructor() {
    super(Topic)
  }

  public async findBySlugs(slugs: string[]): Promise<Entity<TopicType>[]> {
    const topics = await this.model.find({ slug: { $in: slugs } }).lean<TopicType[]>()
    return topics.map((topic) => toEntity(topic))
  }
}
