import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import {
  createVocabularySchema,
  getVocabularyQuestionsSchema,
  importVocabularySchema,
  linkVocabularySchema,
  QUESTION_VOCABULARY_LIST,
  updateVocabularySchema,
  VOCABULARY_LIST
} from './vocabulary.validation'

export type CreateVocabularyBodyType = z.infer<typeof createVocabularySchema>['body']
export type UpdateVocabularyBodyType = z.infer<typeof updateVocabularySchema>['body']
export type VocabularyQueryType = ListQuery<typeof VOCABULARY_LIST>
export type QuestionVocabularyQueryType = ListQuery<typeof QUESTION_VOCABULARY_LIST>
export type LinkVocabularyBodyType = z.infer<typeof linkVocabularySchema>['body']
export type ImportVocabularyBodyType = z.infer<typeof importVocabularySchema>['body']
export type VocabularyQuestionsQueryType = z.infer<typeof getVocabularyQuestionsSchema>['query']
