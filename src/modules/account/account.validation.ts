import { z } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { ACCOUNT_LIMITS, ACCOUNT_STATUS } from './account.constants'

const fullNameSchema = z.string().trim().min(ACCOUNT_LIMITS.FULL_NAME_MIN).max(ACCOUNT_LIMITS.FULL_NAME_MAX)

export const updateProfileSchema = createBodySchema({
  avatarId: objectIdSchema.nullable().optional(),
  fullName: fullNameSchema.optional()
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
