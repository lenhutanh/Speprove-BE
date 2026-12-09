import { z } from 'zod'
import {
  createBodySchema,
  idParamSchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import {
  VOCABULARY_SUGGESTION_KIND,
  VOCABULARY_SUGGESTION_LEVEL,
  VOCABULARY_SUGGESTION_STATUS,
  VOCABULARY_SUGGESTION_SOURCE
} from './vocabulary-suggestion.constants'
import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { defineList } from '~/core/persistence/list'

export const createVocabularySuggestionSchema = createBodySchema({
  questionId: objectIdSchema,
  text: requiredString(1, 255),
  type: z.nativeEnum(VOCABULARY_SUGGESTION_KIND),
  meaningVi: requiredString(1, 500),
  example: requiredString(1, 500),
  level: z.nativeEnum(VOCABULARY_SUGGESTION_LEVEL),
  status: z.nativeEnum(VOCABULARY_SUGGESTION_STATUS).optional()
})

export const updateVocabularySuggestionSchema = updateBodySchema({
  text: requiredString(1, 255).optional(),
  type: z.nativeEnum(VOCABULARY_SUGGESTION_KIND).optional(),
  meaningVi: requiredString(1, 500).optional(),
  example: requiredString(1, 500).optional(),
  level: z.nativeEnum(VOCABULARY_SUGGESTION_LEVEL).optional(),
  status: z.nativeEnum(VOCABULARY_SUGGESTION_STATUS).optional()
})

export const VOCABULARY_SUGGESTION_LIST = defineList({
  pagination: 'offset',
  filters: {
    questionId: objectIdSchema.optional(),
    status: z.nativeEnum(VOCABULARY_SUGGESTION_STATUS).optional(),
    source: z.nativeEnum(VOCABULARY_SUGGESTION_SOURCE).optional(),
    type: z.nativeEnum(VOCABULARY_SUGGESTION_KIND).optional(),
    level: z.nativeEnum(VOCABULARY_SUGGESTION_LEVEL).optional()
  },
  searchable: ['text', 'normalizedText', 'meaningVi', 'example'],
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const vocabularySuggestionQuerySchema = VOCABULARY_SUGGESTION_LIST.requestSchema

export const approvedVocabularySuggestionQuerySchema = queryParamsSchema({
  questionId: objectIdSchema,
  level: z.nativeEnum(VOCABULARY_SUGGESTION_LEVEL).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(12)
})

export const getVocabularyQuerySchema = queryParamsSchema({
  voiceId: objectIdSchema
}).merge(idParamSchema)
