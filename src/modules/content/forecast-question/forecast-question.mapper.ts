import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity, isEntity } from '~/core/persistence/entity.util'
import type { ForecastQuestionType } from './forecast-question.model'
import { readDifficulty } from '../content-difficulty.util'
import { PART_KIND } from '../question/question.constants'
import { AdminForecastQuestionDto, ForecastQuestionResponseDto } from './forecast-question.dto'

@singleton()
export class ForecastQuestionMapper extends BaseMapper<Entity<ForecastQuestionType>, ForecastQuestionResponseDto> {
  toAdminResponse(entity: any): AdminForecastQuestionDto {
    const response = this.toResponse(entity)
    return entity.q.part === PART_KIND.TWO ? { ...response, difficulty: readDifficulty(entity.q.difficulty) } : response
  }

  toResponse(entity: any): ForecastQuestionResponseDto {
    const q = entity.q || entity.questionId
    if (!q) return {} as any
    const forecast = entity.forecastId
    const forecastTopic = entity.forecastTopicId
    const topic = forecastTopic?.topicId
    const isForecastPopulated = isEntity(forecast) && 'name' in forecast && 'slug' in forecast

    const res: ForecastQuestionResponseDto = {
      id: entity.id,
      questionId: q.id,
      content: q.content,
      part: q.part,
      order: entity.order,
      prev: entity.prev,
      next: entity.next
    }

    if (isForecastPopulated) {
      res.forecast = {
        id: forecast.id,
        name: forecast.name,
        slug: forecast.slug
      }
    }

    if (isForecastPopulated) {
      res.forecastTopic = null
    }

    if (isEntity(forecastTopic)) {
      if (isEntity(topic) && 'name' in topic && 'slug' in topic) {
        res.forecastTopic = {
          id: forecastTopic.id,
          topic: {
            id: topic.id,
            name: topic.name,
            slug: topic.slug
          }
        }
      }
    }

    if (isEntity(q.parentId)) {
      res.parent = {
        id: entity.cueCardLinkId ?? null,
        questionId: q.parentId.id,
        content: q.parentId.content,
        part: q.parentId.part,
        category: q.parentId.category
      }
    }

    if (q.part === 2) {
      res.category = q.category
      res.bulletPoints = q.bulletPoints || []
      if (typeof entity.part3Count === 'number') res.part3Count = entity.part3Count
    }

    return res
  }
}
