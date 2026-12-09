import { InferSchemaType, model, models, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { PERMISSION_GROUP_LIMITS } from './permission-group.constants'

const permissionGroupSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: PERMISSION_GROUP_LIMITS.NAME_MIN,
    maxlength: PERMISSION_GROUP_LIMITS.NAME_MAX
  }
})

export type PermissionGroupType = InferSchemaType<typeof permissionGroupSchema> & {
  _id: Types.ObjectId
}

export const PermissionGroup =
  models.PermissionGroup || model<PermissionGroupType>('PermissionGroup', permissionGroupSchema)
