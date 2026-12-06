import { z } from 'zod'
import { objectIdSchema, requiredString } from '~/core/utils/validators.util'
import { GROUP_KIND } from './group.constants'
import { createBodySchema, updateBodySchema } from '~/core/persistence/base.validation'

export const createGroupSchema = createBodySchema({
  name: requiredString(3, 50),
  description: requiredString(0, 255).optional(),
  kind: z.nativeEnum(GROUP_KIND).optional(),
  permissionIds: z.array(objectIdSchema).optional()
})

export const updateGroupSchema = updateBodySchema({
  name: requiredString(3, 50).optional(),
  description: requiredString(0, 255).optional(),
  permissionIds: z.array(objectIdSchema).optional()
})
