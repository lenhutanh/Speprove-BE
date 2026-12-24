import { InferSchemaType, model, models, Schema, Types } from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { ACCOUNT_LIMITS, ACCOUNT_STATUS, INTEREST, OCCUPATION } from './account.constants'

const accountSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  password: {
    type: String,
    default: null,
    select: false
  },
  fullName: {
    type: String,
    required: true,
    trim: true,
    minlength: ACCOUNT_LIMITS.FULL_NAME_MIN,
    maxlength: ACCOUNT_LIMITS.FULL_NAME_MAX
  },
  groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true },
  avatarId: { type: Schema.Types.ObjectId, ref: 'File' },
  isSuperAdmin: { type: Boolean, default: false },
  status: {
    type: String,
    enum: Object.values(ACCOUNT_STATUS),
    default: ACCOUNT_STATUS.ACTIVE
  },
  selectedVoiceId: { type: Schema.Types.ObjectId, ref: 'Voice' },
  balance: { type: Schema.Types.Number, default: 0, required: true },
  phone: { type: String, default: null, trim: true },
  bio: { type: String, default: null, trim: true, maxlength: ACCOUNT_LIMITS.BIO_MAX },
  occupation: { type: String, enum: [...Object.values(OCCUPATION), null], default: null },
  interests: { type: [{ type: String, enum: Object.values(INTEREST) }], default: [] },
  targetBand: {
    type: Number,
    default: null,
    min: ACCOUNT_LIMITS.TARGET_BAND_MIN,
    max: ACCOUNT_LIMITS.TARGET_BAND_MAX
  },
  examDate: { type: Date, default: null },
  onboardedAt: { type: Date, default: null }
})

export type AccountType = InferSchemaType<typeof accountSchema> & {
  _id: Types.ObjectId
}

export const Account = models.Account || model<AccountType>('Account', accountSchema)
