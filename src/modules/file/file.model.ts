import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { FILE_PURPOSE, FILE_REJECT_REASON, FILE_STATUS, FILE_VISIBILITY } from './file.constants'

const fileSchema = createBaseSchema({
  ownerId: { type: Schema.Types.ObjectId, ref: 'Account', default: null },
  purpose: {
    type: String,
    enum: Object.values(FILE_PURPOSE),
    required: true
  },
  visibility: {
    type: String,
    enum: Object.values(FILE_VISIBILITY),
    required: true
  },
  status: {
    type: String,
    enum: Object.values(FILE_STATUS),
    required: true,
    default: FILE_STATUS.PENDING_UPLOAD
  },
  storageKey: { type: String, required: true, unique: true },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  sizeBytes: { type: Number, required: true, min: 0 },
  checksumSha256: { type: String, default: null },
  rejectReason: {
    type: String,
    enum: [...Object.values(FILE_REJECT_REASON), null],
    default: null
  },
  claimedAt: { type: Date, default: null }
})

fileSchema.index({ ownerId: 1, status: 1 })
fileSchema.index({ status: 1, createdAt: 1 })

export type FileType = InferSchemaType<typeof fileSchema> & {
  _id: Types.ObjectId
  createdAt: Date
  updatedAt: Date
}

export const File = models.File || model<FileType>('File', fileSchema)

/** @deprecated Removed by `refactor/practice` */
export type AudioFileType = FileType & {
  url: string
  aiAudioUrl?: string
}

/** @deprecated Removed by `refactor/content-forecast` */
export type ImageFileType = FileType & {
  url: string
}
