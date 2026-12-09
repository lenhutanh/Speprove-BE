import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import type { VocabularySuggestionType } from './vocabulary-suggestion.model'
import { singleton } from 'tsyringe'
import { PublicVocabularySuggestionDto, VocabularySuggestionDto } from './vocabulary-suggestion.dto'

@singleton()
export class VocabularySuggestionMapper extends BaseMapper<Entity<VocabularySuggestionType>, VocabularySuggestionDto> {
  toResponse(entity: Entity<VocabularySuggestionType>): VocabularySuggestionDto {
    const question = this.getQuestionInfo(entity)

    return {
      id: entity.id,
      level: entity.level,
      example: entity.example,
      meaning: entity.meaningVi,
      questionId: question.id,
      source: entity.source,
      status: entity.status,
      text: entity.text,
      type: entity.type,
      occurrenceCount: entity.occurrenceCount ?? 0,
      lastOccurredAt: entity.lastOccurredAt,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt,
      question: question.content || question.part ? question : undefined
    }
  }

  toPublicResponse(entity: Entity<VocabularySuggestionType>): PublicVocabularySuggestionDto {
    return {
      id: entity.id,
      questionId: this.getQuestionInfo(entity).id,
      text: entity.text,
      type: entity.type,
      meaning: entity.meaningVi,
      example: entity.example,
      level: entity.level
    }
  }

  toPublicResponseList(entities: readonly Entity<VocabularySuggestionType>[]): PublicVocabularySuggestionDto[] {
    return entities.map((entity) => this.toPublicResponse(entity))
  }

  private getQuestionInfo(entity: Entity<VocabularySuggestionType>) {
    const question = asPopulated<{ id: string; content?: string; part?: number }>(entity.questionId)

    return {
      id: question ? question.id : entity.questionId,
      content: question?.content,
      part: question?.part
    }
  }
}
