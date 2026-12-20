import { InferSchemaType, model, models, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import {
  VOCABULARY_CEFR,
  VOCABULARY_LEVEL,
  VOCABULARY_LIMITS,
  VOCABULARY_STATUS,
  VOCABULARY_TYPE
} from './vocabulary.constants'

const vocabularySchema = createBaseSchema({
  text: {
    type: String,
    required: true,
    trim: true,
    minlength: VOCABULARY_LIMITS.TEXT_MIN,
    maxlength: VOCABULARY_LIMITS.TEXT_MAX
  },
  normalizedText: { type: String, required: true },
  type: { type: String, enum: Object.values(VOCABULARY_TYPE), required: true },
  ipaUs: { type: String, trim: true, minlength: VOCABULARY_LIMITS.IPA_MIN, maxlength: VOCABULARY_LIMITS.IPA_MAX },
  ipaUk: { type: String, trim: true, minlength: VOCABULARY_LIMITS.IPA_MIN, maxlength: VOCABULARY_LIMITS.IPA_MAX },
  level: { type: String, enum: Object.values(VOCABULARY_LEVEL), required: true },
  cefr: { type: String, enum: Object.values(VOCABULARY_CEFR) },
  meaningVi: {
    type: String,
    required: true,
    trim: true,
    minlength: VOCABULARY_LIMITS.MEANING_MIN,
    maxlength: VOCABULARY_LIMITS.MEANING_MAX
  },
  example: {
    type: String,
    required: true,
    trim: true,
    minlength: VOCABULARY_LIMITS.EXAMPLE_MIN,
    maxlength: VOCABULARY_LIMITS.EXAMPLE_MAX
  },
  status: {
    type: String,
    enum: Object.values(VOCABULARY_STATUS),
    required: true,
    default: VOCABULARY_STATUS.ACTIVE
  }
})

vocabularySchema.index({ normalizedText: 1, type: 1 }, { unique: true })

export type VocabularyDocumentType = InferSchemaType<typeof vocabularySchema> & {
  _id: Types.ObjectId
}

export const Vocabulary = models.Vocabulary || model<VocabularyDocumentType>('Vocabulary', vocabularySchema)
