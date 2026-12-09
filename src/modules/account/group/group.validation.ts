import { z } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { GROUP_LIMITS } from './group.constants'

const groupNameSchema = z.string().trim().min(GROUP_LIMITS.NAME_MIN).max(GROUP_LIMITS.NAME_MAX)
const groupDescriptionSchema = z.string().trim().max(GROUP_LIMITS.DESCRIPTION_MAX)

export const createGroupSchema = createBodySchema({
  name: groupNameSchema,
  description: groupDescriptionSchema.optional(),
  permissionIds: z.array(objectIdSchema).optional()
})

export const updateGroupSchema = updateBodySchema({
  name: groupNameSchema.optional(),
  description: groupDescriptionSchema.optional(),
  permissionIds: z.array(objectIdSchema).optional()
})
