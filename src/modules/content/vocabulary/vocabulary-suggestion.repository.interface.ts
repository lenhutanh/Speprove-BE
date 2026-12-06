import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { VocabularySuggestionType } from './vocabulary-suggestion.model'

export type IVocabularySuggestionRepository = IBaseRepository<VocabularySuggestionType>
