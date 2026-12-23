import { z } from 'zod'
import { createPermissionSchema, updatePermissionSchema } from './permission.validation'

export type CreatePermissionBodyType = z.infer<typeof createPermissionSchema>['body']
export type UpdatePermissionBodyType = z.infer<typeof updatePermissionSchema>['body']
