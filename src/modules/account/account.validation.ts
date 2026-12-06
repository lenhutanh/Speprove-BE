import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { updateBodySchema } from '../../core/persistence/base.validation'

export const updateProfileSchema = updateBodySchema({
  avatarId: objectIdSchema.nullable().optional(),
  fullName: requiredString(1, 56).optional()
})

export const updateSelectedVoiceSchema = updateBodySchema({
  selectedVoiceId: objectIdSchema
})
