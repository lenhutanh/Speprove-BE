import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'

const permissionSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: { type: String, required: true, unique: true, trim: true },
  description: { type: String, default: '' },
  pCode: { type: String, required: true, unique: true, trim: true },
  permissionGroupId: { type: Schema.Types.ObjectId, ref: 'PermissionGroup', required: true }
})

export type PermissionType = InferSchemaType<typeof permissionSchema> & {
  _id: Types.ObjectId
}

export const Permission = models.Permission || model<PermissionType>('Permission', permissionSchema)
