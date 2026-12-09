import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { PERMISSION_GROUP_LIMITS } from './permission-group.constants'

const permissionGroupNameSchema = z
  .string()
  .trim()
  .min(PERMISSION_GROUP_LIMITS.NAME_MIN)
  .max(PERMISSION_GROUP_LIMITS.NAME_MAX)

export const createPermissionGroupSchema = createBodySchema({
  name: permissionGroupNameSchema
})

export const updatePermissionGroupSchema = updateBodySchema({
  name: permissionGroupNameSchema.optional()
})
