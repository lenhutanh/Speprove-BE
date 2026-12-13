import { InferSchemaType, model, models, Types } from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { hasAtMostDecimals } from '~/core/utils/validators.util'
import {
  VOICE_CODE_RULE,
  VOICE_DEFAULTS,
  VOICE_GENDER,
  VOICE_LIMITS,
  VOICE_NAME_COLLATION,
  VOICE_STATUS
} from './voice.constants'

const voiceSchema = createBaseSchema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: VOICE_LIMITS.NAME_MIN,
    maxlength: VOICE_LIMITS.NAME_MAX
  },
  voiceCode: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    minlength: VOICE_LIMITS.VOICE_CODE_MIN,
    maxlength: VOICE_LIMITS.VOICE_CODE_MAX,
    match: VOICE_CODE_RULE
  },
  gender: { type: String, enum: Object.values(VOICE_GENDER), required: true },
  locale: {
    type: String,
    required: true,
    trim: true,
    minlength: VOICE_LIMITS.LOCALE_MIN,
    maxlength: VOICE_LIMITS.LOCALE_MAX
  },
  speed: {
    type: Number,
    required: true,
    default: VOICE_DEFAULTS.SPEED,
    min: VOICE_LIMITS.SPEED_MIN,
    max: VOICE_LIMITS.SPEED_MAX,
    validate: (value: number) => hasAtMostDecimals(value, VOICE_LIMITS.SPEED_DECIMALS)
  },
  pitch: {
    type: Number,
    required: true,
    default: VOICE_DEFAULTS.PITCH,
    min: VOICE_LIMITS.PITCH_MIN,
    max: VOICE_LIMITS.PITCH_MAX,
    validate: Number.isInteger
  },
  status: { type: String, enum: Object.values(VOICE_STATUS), required: true, default: VOICE_STATUS.INACTIVE },
  isDefault: { type: Boolean, required: true, default: false }
})

voiceSchema.index({ isDefault: 1 }, { unique: true, partialFilterExpression: { isDefault: true } })

voiceSchema.index({ name: 1 }, { unique: true, collation: VOICE_NAME_COLLATION })

export type VoiceType = InferSchemaType<typeof voiceSchema> & {
  _id: Types.ObjectId
}

export const Voice = models.Voice || model<VoiceType>('Voice', voiceSchema)
