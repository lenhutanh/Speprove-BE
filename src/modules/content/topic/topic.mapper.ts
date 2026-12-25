import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import { readDifficulty } from '../content-difficulty.util'
import type { ThemeRefDto } from '../theme/theme.dto'
import type { TopicType } from './topic.model'
import { TopicResponseDto } from './topic.dto'

@singleton()
export class TopicMapper extends BaseMapper<Entity<TopicType>, TopicResponseDto> {
  toResponse(entity: Entity<TopicType>, themes?: ReadonlyMap<string, ThemeRefDto>): TopicResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      difficulty: readDifficulty(entity.difficulty),
      status: entity.status,
      theme: themes?.get(String(entity.themeId)) ?? null
    }
  }
}
