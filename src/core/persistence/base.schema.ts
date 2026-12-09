import { Schema, SchemaDefinition } from 'mongoose'

const AUDIT_FIELDS = {
  createdBy: { type: Schema.Types.ObjectId, ref: 'Account', default: null },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'Account', default: null }
}

export const SOFT_DELETE_FIELDS = {
  deletedAt: { type: Date, default: null },
  deletedBy: { type: Schema.Types.ObjectId, ref: 'Account', default: null }
}

export const createBaseSchema = <const D extends SchemaDefinition>(
  definition: D,
  options: { discriminatorKey?: string } = {}
) =>
  new Schema(
    { ...definition, ...AUDIT_FIELDS },
    {
      ...options,
      timestamps: true,
      versionKey: 'version',
      toJSON: { virtuals: true, versionKey: false },
      toObject: { virtuals: true }
    }
  )
