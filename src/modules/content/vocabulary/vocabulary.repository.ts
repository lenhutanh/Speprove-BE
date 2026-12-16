import { BaseRepository } from '~/core/persistence/base.repository'
import { Vocabulary, VocabularyDocumentType } from './vocabulary.model'
import { IVocabularyRepository } from './vocabulary.repository.interface'

export class VocabularyRepository extends BaseRepository<VocabularyDocumentType> implements IVocabularyRepository {
  constructor() {
    super(Vocabulary)
  }
}
