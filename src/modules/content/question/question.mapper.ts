import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import { readDifficulty } from '../content-difficulty.util'
import type { ThemeRefDto } from '../theme/theme.dto'
import type { Part2QuestionType, Part3QuestionType, QuestionType } from './question.model'
import { QuestionResponseDto } from './question.dto'

@singleton()
export class QuestionMapper extends BaseMapper<Entity<QuestionType>, QuestionResponseDto> {
  toResponse(entity: Entity<QuestionType>, themes?: ReadonlyMap<string, ThemeRefDto>): QuestionResponseDto {
    const response: QuestionResponseDto = {
      id: entity.id,
      content: entity.content,
      part: entity.part,
      status: entity.status,
      topicId: entity.topicId ? String(entity.topicId) : undefined,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    }

    if (entity.part === 2) {
      const p2 = entity as Entity<Part2QuestionType>
      response.category = p2.category
      response.difficulty = readDifficulty(p2.difficulty)
      response.theme = themes?.get(String(p2.themeId)) ?? null
      response.bulletPoints = p2.bulletPoints || []
    }

    if (entity.part === 3) {
      const p3 = entity as Entity<Part3QuestionType>
      response.parentId = String(p3.parentId)
    }

    return response
  }
}
