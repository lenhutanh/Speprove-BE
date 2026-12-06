import { requiredString } from '~/core/utils/validators.util'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'

export const createPermissionGroupSchema = createBodySchema({
  name: requiredString(3, 50)
})

export const updatePermissionGroupSchema = updateBodySchema({
  name: requiredString(3, 50).optional()
})
