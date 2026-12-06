import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity, isEntity } from '~/core/persistence/entity.util'
import type { ForecastTopicType } from './forecast-topic.model'
import { ForecastTopicResponseDto } from './forecast-topic.dto'

@singleton()
export class ForecastTopicMapper extends BaseMapper<Entity<ForecastTopicType>, ForecastTopicResponseDto> {
  toResponse(entity: Entity<ForecastTopicType>): ForecastTopicResponseDto {
    const topic = entity.topicId as any
    const forecast = entity.forecastId as any
    const isTopicPopulated = isEntity(topic)
    const isForecastPopulated = isEntity(forecast) && 'name' in forecast && 'slug' in forecast

    const response: ForecastTopicResponseDto = {
      id: entity.id,
      order: entity.order,
      topic: {
        id: isTopicPopulated ? topic.id : entity.topicId.toString(),
        name: isTopicPopulated ? topic.name : '',
        slug: isTopicPopulated ? topic.slug : ''
      },
      name: isTopicPopulated ? topic.name : '',
      slug: isTopicPopulated ? topic.slug : ''
    }

    if (isForecastPopulated) {
      response.forecast = {
        id: forecast.id,
        name: forecast.name,
        slug: forecast.slug
      }
    }

    return response
  }
}
