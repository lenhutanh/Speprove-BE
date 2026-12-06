import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { TopicType } from './topic.model'
import { TopicResponseDto } from './topic.dto'

@singleton()
export class TopicMapper extends BaseMapper<Entity<TopicType>, TopicResponseDto> {
  toResponse(entity: Entity<TopicType>): TopicResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      status: entity.status
    }
  }
}
