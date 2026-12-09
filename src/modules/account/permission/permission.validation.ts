import { z } from 'zod'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'
import { objectIdSchema } from '~/core/utils/validators.util'
import { defineList } from '~/core/persistence/list'
import { PERMISSION_LIMITS } from './permission.constants'

const permissionNameSchema = z.string().trim().min(PERMISSION_LIMITS.NAME_MIN).max(PERMISSION_LIMITS.NAME_MAX)
const permissionDescriptionSchema = z.string().trim().max(PERMISSION_LIMITS.DESCRIPTION_MAX)
const permissionCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(PERMISSION_LIMITS.CODE_MIN)
  .max(PERMISSION_LIMITS.CODE_MAX)

export const createPermissionSchema = createBodySchema({
  name: permissionNameSchema,
  description: permissionDescriptionSchema.optional(),
  code: permissionCodeSchema,
  permissionGroupId: objectIdSchema
})

export const updatePermissionSchema = updateBodySchema({
  name: permissionNameSchema.optional(),
  description: permissionDescriptionSchema.optional(),
  code: permissionCodeSchema.optional(),
  permissionGroupId: objectIdSchema.optional()
})

export const PERMISSION_LIST = defineList({
  pagination: 'none',
  cap: 200,
  defaultSort: { field: 'code', order: 'asc' }
})
