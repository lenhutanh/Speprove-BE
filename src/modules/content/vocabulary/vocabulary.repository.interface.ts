import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { VocabularyDocumentType } from './vocabulary.model'

export type IVocabularyRepository = IBaseRepository<VocabularyDocumentType>
