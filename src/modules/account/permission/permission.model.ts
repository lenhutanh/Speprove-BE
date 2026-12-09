import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { PERMISSION_LIMITS } from './permission.constants'

const permissionSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: PERMISSION_LIMITS.NAME_MIN,
    maxlength: PERMISSION_LIMITS.NAME_MAX
  },
  description: {
    type: String,
    default: '',
    trim: true,
    maxlength: PERMISSION_LIMITS.DESCRIPTION_MAX
  },
  code: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    uppercase: true,
    minlength: PERMISSION_LIMITS.CODE_MIN,
    maxlength: PERMISSION_LIMITS.CODE_MAX
  },
  permissionGroupId: { type: Schema.Types.ObjectId, ref: 'PermissionGroup', required: true }
})

export type PermissionType = InferSchemaType<typeof permissionSchema> & {
  _id: Types.ObjectId
}

export const Permission = models.Permission || model<PermissionType>('Permission', permissionSchema)
