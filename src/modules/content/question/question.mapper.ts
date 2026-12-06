import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity, isEntity } from '~/core/persistence/entity.util'
import type { Part2QuestionType, Part3QuestionType, QuestionType } from './question.model'
import { QuestionResponseDto } from './question.dto'

export class QuestionMapper extends BaseMapper<Entity<QuestionType>, QuestionResponseDto> {
  toResponse(entity: any): QuestionResponseDto {
    const response: QuestionResponseDto = {
      id: entity.id,
      content: entity.content,
      part: entity.part,
      status: entity.status,
      topicId: isEntity(entity.topicId) ? entity.topicId.id : entity.topicId?.toString(),
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    }

    if (entity.part === 2) {
      const p2 = entity as Part2QuestionType
      response.category = p2.category
      response.bulletPoints = p2.bulletPoints || []
    }

    if (entity.part === 3) {
      const p3 = entity as Part3QuestionType
      response.parentId = isEntity(p3.parentId) ? p3.parentId.id : p3.parentId?.toString()
    }

    return response
  }
}
