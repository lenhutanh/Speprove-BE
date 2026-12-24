import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { NOTIFICATION_REF_TYPE, NOTIFICATION_TTL_SECONDS, NOTIFICATION_KIND } from './notification.constants'

const notificationSchema = createBaseSchema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
  type: { type: String, enum: Object.values(NOTIFICATION_KIND), required: true },
  title: { type: String, required: true, trim: true },
  body: { type: String, required: true, trim: true },
  refType: { type: String, enum: Object.values(NOTIFICATION_REF_TYPE) },
  refId: { type: mongoose.Schema.Types.ObjectId },
  refCode: { type: String },
  readAt: { type: Date, default: null },
  idempotencyKey: { type: String, trim: true }
})

notificationSchema.index({ userId: 1, createdAt: -1 })
notificationSchema.index({ userId: 1, readAt: 1 })
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_SECONDS })
notificationSchema.index(
  { idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $exists: true } } }
)

export type NotificationType = mongoose.InferSchemaType<typeof notificationSchema> & {
  _id: mongoose.Types.ObjectId
}

export const Notification =
  mongoose.models.Notification || mongoose.model<NotificationType>('Notification', notificationSchema)
