import { z } from 'zod'
import {
  idParamSchema,
  createBodySchema,
  createUnionSchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { duplicateIndexes, objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { QUESTION_LIST } from '../question/question.validation'
import {
  VOCABULARY_CEFR,
  VOCABULARY_LEVEL,
  VOCABULARY_LIMITS,
  VOCABULARY_MESSAGES,
  VOCABULARY_STATUS,
  VOCABULARY_TYPE
} from './vocabulary.constants'
import { formatIpa, normalizeVocabularyText } from './vocabulary.util'

const ipaInput = z.string().trim().transform(formatIpa).pipe(z.string().max(VOCABULARY_LIMITS.IPA_MAX))

const newIpa = z
  .string()
  .trim()
  .transform(formatIpa)
  .pipe(requiredString(VOCABULARY_LIMITS.IPA_MIN, VOCABULARY_LIMITS.IPA_MAX))
  .optional()

const fields = {
  text: requiredString(VOCABULARY_LIMITS.TEXT_MIN, VOCABULARY_LIMITS.TEXT_MAX),
  type: z.enum(VOCABULARY_TYPE),
  ipaUs: newIpa,
  ipaUk: newIpa,
  cefr: z.enum(VOCABULARY_CEFR),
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
  ipaUs: ipaInput.optional(),
  ipaUk: ipaInput.optional(),
  cefr: fields.cefr.optional(),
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
    cefr: z.enum(VOCABULARY_CEFR).optional(),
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

const idList = (max: number) => z.array(objectIdSchema).min(1).max(max)

export const getVocabularyCountsSchema = queryParamsSchema({
  questionIds: z
    .string()
    .transform((value) => value.split(','))
    .pipe(idList(VOCABULARY_LIMITS.COUNTS_MAX))
})

export const getVocabularyQuestionsSchema = QUESTION_LIST.requestSchema.extend(idParamSchema.shape)

export const linkVocabularySchema = createUnionSchema(
  z
    .object({
      vocabularyIds: idList(VOCABULARY_LIMITS.LINKS_MAX),
      questionIds: idList(VOCABULARY_LIMITS.LINKS_MAX)
    })
    .refine((body) => body.vocabularyIds.length === 1 || body.questionIds.length === 1, VOCABULARY_MESSAGES.LINK_SHAPE)
)

export const unlinkVocabularySchema = z.object({
  params: z.object({ id: objectIdSchema, questionId: objectIdSchema })
})

const importWordSchema = z.object({
  text: fields.text,
  type: fields.type,
  ipaUs: fields.ipaUs,
  ipaUk: fields.ipaUk,
  cefr: fields.cefr,
  meaningVi: fields.meaningVi,
  example: fields.example
})

export const importVocabularySchema = createBodySchema({
  questionId: objectIdSchema.optional(),
  words: z
    .array(importWordSchema)
    .min(1)
    .max(VOCABULARY_LIMITS.IMPORT_MAX)
    .superRefine((words, ctx) => {
      const keys = words.map((word) => `${word.type}:${normalizeVocabularyText(word.text)}`)
      for (const index of duplicateIndexes(keys, (key) => key)) {
        ctx.addIssue({ code: 'custom', path: [index, 'text'], message: VOCABULARY_MESSAGES.IMPORT_DUPLICATE })
      }
    })
})

export const getVocabularyAudioSchema = queryParamsSchema({
  voiceId: objectIdSchema
}).merge(idParamSchema)
