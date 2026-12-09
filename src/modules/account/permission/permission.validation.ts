import { createBodySchema, updateBodySchema } from '../../../core/persistence/base.validation'
import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { defineList } from '~/core/persistence/list'

export const createPermissionSchema = createBodySchema({
  name: requiredString(3, 50),
  description: requiredString(0, 255).optional(),
  pCode: requiredString(2, 50),
  permissionGroupId: objectIdSchema
})

export const updatePermissionSchema = updateBodySchema({
  name: requiredString(3, 50).optional(),
  description: requiredString(0, 255).optional(),
  pCode: requiredString(2, 50).optional()
})

export const PERMISSION_LIST = defineList({
  pagination: 'none',
  cap: 200,
  defaultSort: { field: 'pCode', order: 'asc' }
})
