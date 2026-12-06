import { InferSchemaType, model, models, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'

const permissionGroupSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: { type: String, required: true, unique: true, trim: true }
})

export type PermissionGroupType = InferSchemaType<typeof permissionGroupSchema> & {
  _id: Types.ObjectId
}

export const PermissionGroup =
  models.PermissionGroup || model<PermissionGroupType>('PermissionGroup', permissionGroupSchema)
