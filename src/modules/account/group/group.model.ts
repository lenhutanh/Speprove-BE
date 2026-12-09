import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'

const groupSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: { type: String, required: true, unique: true, trim: true },
  description: { type: String, default: '' },
  kind: { type: Number, required: true },
  permissionIds: [{ type: Schema.Types.ObjectId, ref: 'Permission' }]
})

export type GroupType = InferSchemaType<typeof groupSchema> & {
  _id: Types.ObjectId
}

export const Group = models.Group || model<GroupType>('Group', groupSchema)
