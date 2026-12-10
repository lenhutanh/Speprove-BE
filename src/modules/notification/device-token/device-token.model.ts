import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { DEVICE_PLATFORM } from '../notification.constants'

const deviceTokenSchema = createBaseSchema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
  fid: { type: String, required: true, trim: true },
  platform: { type: String, enum: Object.values(DEVICE_PLATFORM), required: true },
  deviceId: { type: String, trim: true },
  lastActiveAt: { type: Date, default: Date.now }
})

deviceTokenSchema.index({ userId: 1 })
deviceTokenSchema.index({ fid: 1 }, { unique: true })
deviceTokenSchema.index(
  { userId: 1, deviceId: 1 },
  { unique: true, partialFilterExpression: { deviceId: { $exists: true } } }
)

export type DeviceTokenType = mongoose.InferSchemaType<typeof deviceTokenSchema> & {
  _id: mongoose.Types.ObjectId
}

export const DeviceToken =
  mongoose.models.DeviceToken || mongoose.model<DeviceTokenType>('DeviceToken', deviceTokenSchema)
