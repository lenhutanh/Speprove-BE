import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { Vocabulary, VocabularyDocumentType } from './vocabulary.model'
import { IVocabularyRepository, VocabularyKey } from './vocabulary.repository.interface'

export class VocabularyRepository extends BaseRepository<VocabularyDocumentType> implements IVocabularyRepository {
  constructor() {
    super(Vocabulary)
  }

  public async findByKeys(keys: VocabularyKey[]): Promise<Entity<VocabularyDocumentType>[]> {
    return await this.findMany(
      { $or: keys.map(({ normalizedText, type }) => ({ normalizedText, type })) },
      { limit: keys.length }
    )
  }
}
