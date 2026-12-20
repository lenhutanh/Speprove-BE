import { singleton } from 'tsyringe'
import { Entity } from '~/core/persistence/entity.util'
import { PublicVocabularyDto, VocabularyResponseDto } from './vocabulary.dto'
import type { VocabularyDocumentType } from './vocabulary.model'

@singleton()
export class VocabularyMapper {
  toResponse(entity: Entity<VocabularyDocumentType>, questionIds: string[]): VocabularyResponseDto {
    return {
      ...this.toWord(entity),
      status: entity.status,
      questionIds,
      createdAt: entity.createdAt,
      updatedAt: entity.updatedAt
    }
  }

  toPublicResponse(entity: Entity<VocabularyDocumentType>, questionId: string): PublicVocabularyDto {
    return { ...this.toWord(entity), questionId }
  }

  private toWord(entity: Entity<VocabularyDocumentType>) {
    return {
      id: entity.id,
      text: entity.text,
      type: entity.type,
      ipaUs: entity.ipaUs ?? undefined,
      ipaUk: entity.ipaUk ?? undefined,
      meaning: entity.meaningVi,
      example: entity.example,
      level: entity.level,
      cefr: entity.cefr ?? undefined
    }
  }
}
