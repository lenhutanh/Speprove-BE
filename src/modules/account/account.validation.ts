import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { updateBodySchema } from '../../core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'

export const updateProfileSchema = updateBodySchema({
  avatarId: objectIdSchema.nullable().optional(),
  fullName: requiredString(1, 56).optional()
})

export const updateSelectedVoiceSchema = updateBodySchema({
  selectedVoiceId: objectIdSchema
})

export const ACCOUNT_LIST = defineList({ pagination: 'offset', defaultSort: { field: 'createdAt', order: 'desc' } })

export const accountListSchema = ACCOUNT_LIST.requestSchema
