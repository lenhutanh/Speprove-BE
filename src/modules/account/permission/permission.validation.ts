import { z } from 'zod'
import { objectIdSchema } from '~/core/utils/validators.util'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { PERMISSION_CODE_PATTERN, PERMISSION_LIMITS } from './permission.constants'

const nameSchema = z.string().trim().min(PERMISSION_LIMITS.NAME_MIN).max(PERMISSION_LIMITS.NAME_MAX)
const descriptionSchema = z.string().trim().max(PERMISSION_LIMITS.DESCRIPTION_MAX)

const codeSchema = z.string().trim().max(PERMISSION_LIMITS.CODE_MAX).regex(PERMISSION_CODE_PATTERN)

export const createPermissionSchema = createBodySchema({
  code: codeSchema,
  name: nameSchema,
  description: descriptionSchema.optional(),
  permissionGroupId: objectIdSchema
})

export const updatePermissionSchema = updateBodySchema({
  code: codeSchema.optional(),
  name: nameSchema.optional(),
  description: descriptionSchema.optional(),
  permissionGroupId: objectIdSchema.optional()
})
