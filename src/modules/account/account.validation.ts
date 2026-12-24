import { z } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'
import { VIETNAM_TIME_ZONE } from '~/core/utils/period.util'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import {
  ACCOUNT_LIMITS,
  ACCOUNT_STATUS,
  INTEREST,
  ISO_DATE_PATTERN,
  OCCUPATION,
  PHONE_PATTERN
} from './account.constants'

const fullNameSchema = z.string().trim().min(ACCOUNT_LIMITS.FULL_NAME_MIN).max(ACCOUNT_LIMITS.FULL_NAME_MAX)

const phoneSchema = z
  .string()
  .transform((value) => value.replace(/\s+/g, ''))
  .pipe(z.string().regex(PHONE_PATTERN, 'Phone must be 8 to 15 digits with an optional leading +'))

export const targetBandSchema = z
  .number()
  .min(ACCOUNT_LIMITS.TARGET_BAND_MIN)
  .max(ACCOUNT_LIMITS.TARGET_BAND_MAX)
  .multipleOf(ACCOUNT_LIMITS.TARGET_BAND_STEP)

const todayInVietnam = () => new Intl.DateTimeFormat('en-CA', { timeZone: VIETNAM_TIME_ZONE }).format(new Date())

const isRealIsoDate = (value: string) => {
  if (!ISO_DATE_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export const examDateSchema = z
  .string()
  .trim()
  .refine(isRealIsoDate, 'Exam date must be a valid YYYY-MM-DD date')
  .refine((value) => value >= todayInVietnam(), 'Exam date must be today or later')
  .transform((value) => new Date(`${value}T00:00:00.000Z`))

const interestsSchema = z
  .array(z.enum(INTEREST))
  .max(ACCOUNT_LIMITS.INTERESTS_MAX)
  .refine((interests) => new Set(interests).size === interests.length, 'Interests must be different')

export const updateProfileSchema = createBodySchema({
  avatarId: objectIdSchema.nullable().optional(),
  fullName: fullNameSchema.optional(),
  phone: phoneSchema.nullable().optional(),
  bio: z.string().trim().max(ACCOUNT_LIMITS.BIO_MAX).nullable().optional(),
  occupation: z.enum(OCCUPATION).nullable().optional(),
  interests: interestsSchema.optional(),
  targetBand: targetBandSchema.nullable().optional(),
  examDate: examDateSchema.nullable().optional()
})

export const updateSelectedVoiceSchema = createBodySchema({
  selectedVoiceId: objectIdSchema
})

export const updateAccountStatusSchema = updateBodySchema({
  status: z.enum([ACCOUNT_STATUS.ACTIVE, ACCOUNT_STATUS.LOCKED])
})

export const updateAccountGroupSchema = updateBodySchema({
  groupId: objectIdSchema
})

export const ACCOUNT_LIST = defineList({
  pagination: 'offset',
  searchable: ['email', 'fullName'],
  filters: {
    status: z.enum([ACCOUNT_STATUS.ACTIVE, ACCOUNT_STATUS.LOCKED]).optional(),
    groupId: objectIdSchema.optional()
  },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const accountListSchema = ACCOUNT_LIST.requestSchema
