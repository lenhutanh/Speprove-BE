import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import type { ForecastTopicType } from './forecast-topic.model'
import type { ContentDifficulty } from '../content-difficulty.constants'
import { readDifficulty } from '../content-difficulty.util'
import { AdminForecastTopicDto, ForecastTopicResponseDto } from './forecast-topic.dto'

@singleton()
export class ForecastTopicMapper extends BaseMapper<Entity<ForecastTopicType>, ForecastTopicResponseDto> {
  toAdminResponse(entity: Entity<ForecastTopicType> & { questionCount: number }): AdminForecastTopicDto {
    const topic = asPopulated<{ difficulty?: ContentDifficulty }>(entity.topicId)
    return {
      ...this.toResponse(entity),
      difficulty: readDifficulty(topic?.difficulty),
      questionCount: entity.questionCount
    }
  }

  toResponse(entity: Entity<ForecastTopicType>): ForecastTopicResponseDto {
    const topic = asPopulated<{ id: string; name: string; slug: string }>(entity.topicId)
    const forecast = asPopulated<{ id: string; name: string; slug: string }>(entity.forecastId)

    const response: ForecastTopicResponseDto = {
      id: entity.id,
      order: entity.order,
      topic: {
        id: topic ? topic.id : entity.topicId,
        name: topic?.name ?? '',
        slug: topic?.slug ?? ''
      },
      name: topic?.name ?? '',
      slug: topic?.slug ?? ''
    }

    if (forecast && 'name' in forecast && 'slug' in forecast) {
      response.forecast = {
        id: forecast.id,
        name: forecast.name,
        slug: forecast.slug
      }
    }

    return response
  }
}
