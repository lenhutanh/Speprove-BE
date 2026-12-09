import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { GROUP_LIMITS } from './group.constants'

const groupSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: GROUP_LIMITS.NAME_MIN,
    maxlength: GROUP_LIMITS.NAME_MAX
  },
  description: {
    type: String,
    default: '',
    trim: true,
    maxlength: GROUP_LIMITS.DESCRIPTION_MAX
  },
  permissionIds: [{ type: Schema.Types.ObjectId, ref: 'Permission' }]
})

export type GroupType = InferSchemaType<typeof groupSchema> & {
  _id: Types.ObjectId
}

export const Group = models.Group || model<GroupType>('Group', groupSchema)
