import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { hasAtMostDecimals } from '~/core/utils/validators.util'
import { VOICE_CODE_RULE, VOICE_CODE_RULE_MESSAGE, VOICE_GENDER, VOICE_LIMITS, VOICE_STATUS } from './voice.constants'

export const voiceNameSchema = z.string().trim().min(VOICE_LIMITS.NAME_MIN).max(VOICE_LIMITS.NAME_MAX)

export const voiceCodeSchema = z
  .string()
  .trim()
  .min(VOICE_LIMITS.VOICE_CODE_MIN)
  .max(VOICE_LIMITS.VOICE_CODE_MAX)
  .regex(VOICE_CODE_RULE, VOICE_CODE_RULE_MESSAGE)

export const voiceSpeedSchema = z
  .number()
  .min(VOICE_LIMITS.SPEED_MIN)
  .max(VOICE_LIMITS.SPEED_MAX)
  .refine((value) => hasAtMostDecimals(value, VOICE_LIMITS.SPEED_DECIMALS), {
    message: `Speed must have at most ${VOICE_LIMITS.SPEED_DECIMALS} decimals`
  })

export const voicePitchSchema = z.number().int().min(VOICE_LIMITS.PITCH_MIN).max(VOICE_LIMITS.PITCH_MAX)

export const voiceStatusSchema = z.enum([VOICE_STATUS.ACTIVE, VOICE_STATUS.INACTIVE])

export const createVoiceSchema = createBodySchema({
  voiceCode: voiceCodeSchema,
  name: voiceNameSchema.optional(),
  speed: voiceSpeedSchema.optional(),
  pitch: voicePitchSchema.optional()
})

export const updateVoiceSchema = updateBodySchema({
  name: voiceNameSchema.optional(),
  speed: voiceSpeedSchema.optional(),
  pitch: voicePitchSchema.optional()
}).refine((data) => Object.values(data.body).some((value) => value !== undefined), {
  message: 'Send at least one of name, speed or pitch',
  path: ['body']
})

export const updateVoiceStatusSchema = updateBodySchema({
  status: voiceStatusSchema
})

export const voiceLocaleFilterSchema = z.string().trim().min(VOICE_LIMITS.LOCALE_MIN).max(VOICE_LIMITS.LOCALE_MAX)

export const voiceGenderSchema = z.enum(VOICE_GENDER)

export const VOICE_LIST = defineList({ pagination: 'none', cap: 100, defaultSort: { field: 'name', order: 'asc' } })

export const VOICE_ADMIN_LIST = defineList({
  pagination: 'none',
  cap: 100,
  filters: {
    locale: voiceLocaleFilterSchema.optional(),
    gender: voiceGenderSchema.optional()
  },
  searchable: ['name', 'voiceCode'],
  defaultSort: { field: 'name', order: 'asc' }
})

export const voiceListQuerySchema = VOICE_ADMIN_LIST.requestSchema
