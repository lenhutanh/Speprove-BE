import { z } from 'zod'
import {
  idParamSchema,
  createBodySchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { VOCABULARY_LEVEL, VOCABULARY_LIMITS, VOCABULARY_STATUS, VOCABULARY_TYPE } from './vocabulary.constants'

const fields = {
  text: requiredString(VOCABULARY_LIMITS.TEXT_MIN, VOCABULARY_LIMITS.TEXT_MAX),
  type: z.enum(VOCABULARY_TYPE),
  ipa: requiredString(VOCABULARY_LIMITS.IPA_MIN, VOCABULARY_LIMITS.IPA_MAX).optional(),
  level: z.enum(VOCABULARY_LEVEL),
  meaningVi: requiredString(VOCABULARY_LIMITS.MEANING_MIN, VOCABULARY_LIMITS.MEANING_MAX),
  example: requiredString(VOCABULARY_LIMITS.EXAMPLE_MIN, VOCABULARY_LIMITS.EXAMPLE_MAX),
  questionIds: z.array(objectIdSchema).max(VOCABULARY_LIMITS.QUESTIONS_MAX)
}

export const createVocabularySchema = createBodySchema({
  ...fields,
  questionIds: fields.questionIds.default([])
})

const vocabularyChanges = updateBodySchema({
  text: fields.text.optional(),
  type: fields.type.optional(),
  ipa: fields.ipa,
  level: fields.level.optional(),
  meaningVi: fields.meaningVi.optional(),
  example: fields.example.optional(),
  questionIds: fields.questionIds.optional()
})

export const updateVocabularySchema = vocabularyChanges.extend({
  body: vocabularyChanges.shape.body.refine((body) => Object.keys(body).length > 0, 'Send a field to change')
})

export const updateVocabularyStatusSchema = updateBodySchema({
  status: z.enum(VOCABULARY_STATUS)
})

export const VOCABULARY_LIST = defineList({
  pagination: 'offset',
  filters: {
    questionId: objectIdSchema.optional(),
    type: z.enum(VOCABULARY_TYPE).optional(),
    level: z.enum(VOCABULARY_LEVEL).optional(),
    status: z.enum(VOCABULARY_STATUS).optional()
  },
  searchable: ['text', 'normalizedText', 'meaningVi', 'example'],
  sortable: ['createdAt', 'text'],
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getAllVocabularySchema = VOCABULARY_LIST.requestSchema

export const QUESTION_VOCABULARY_LIST = defineList({
  pagination: 'offset',
  filters: {
    questionId: objectIdSchema,
    level: z.enum(VOCABULARY_LEVEL).optional()
  },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const getVocabularySchema = QUESTION_VOCABULARY_LIST.requestSchema

export const getVocabularyAudioSchema = queryParamsSchema({
  voiceId: objectIdSchema
}).merge(idParamSchema)
