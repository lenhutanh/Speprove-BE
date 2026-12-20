import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { VocabularyType } from './vocabulary.constants'
import type { VocabularyDocumentType } from './vocabulary.model'

export type VocabularyKey = { normalizedText: string; type: VocabularyType }

export interface IVocabularyRepository extends IBaseRepository<VocabularyDocumentType> {
  findByKeys(keys: VocabularyKey[]): Promise<Entity<VocabularyDocumentType>[]>
}
