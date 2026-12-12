import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'

const generatedAudioSchema = createBaseSchema({
  cacheKey: { type: String, required: true, unique: true },
  fileId: { type: Schema.Types.ObjectId, required: true },
  text: { type: String, required: true },
  voiceCode: { type: String, required: true }
})

export type GeneratedAudioType = InferSchemaType<typeof generatedAudioSchema> & {
  _id: Types.ObjectId
}

export const GeneratedAudio = models.GeneratedAudio || model<GeneratedAudioType>('GeneratedAudio', generatedAudioSchema)
