import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'

const questionVocabularySchema = createBaseSchema({
  questionId: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
  vocabularyId: { type: Schema.Types.ObjectId, ref: 'Vocabulary', required: true }
})

questionVocabularySchema.index({ questionId: 1, vocabularyId: 1 }, { unique: true })
questionVocabularySchema.index({ vocabularyId: 1 })

export type QuestionVocabularyType = InferSchemaType<typeof questionVocabularySchema> & {
  _id: Types.ObjectId
}

export const QuestionVocabulary =
  models.QuestionVocabulary || model<QuestionVocabularyType>('QuestionVocabulary', questionVocabularySchema)
