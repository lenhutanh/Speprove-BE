import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import {
  approvedVocabularySuggestionQuerySchema,
  createVocabularySuggestionSchema,
  updateVocabularySuggestionSchema,
  VOCABULARY_SUGGESTION_LIST
} from './vocabulary-suggestion.validation'

export type CreateVocabularySuggestionData = z.infer<typeof createVocabularySuggestionSchema>['body']
export type UpdateVocabularySuggestionData = z.infer<typeof updateVocabularySuggestionSchema>['body']
export type VocabularySuggestionQuery = ListQuery<typeof VOCABULARY_SUGGESTION_LIST>
export type ApprovedVocabularySuggestionQuery = z.infer<typeof approvedVocabularySuggestionQuerySchema>['query']
