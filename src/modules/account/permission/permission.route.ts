import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { PermissionController } from './permission.controller'
import { createPermissionSchema, updatePermissionSchema } from './permission.validation'
import { authMiddleware } from '~/core/middlewares/auth.middleware'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION:LIST'),
    bindHandler(PermissionController, 'getList')
  )
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION:CREATE'),
    validateMiddleware(createPermissionSchema),
    bindHandler(PermissionController, 'create')
  )

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION:UPDATE'),
    validateMiddleware(updatePermissionSchema),
    bindHandler(PermissionController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION:DELETE'),
    validateMiddleware(idParamSchema),
    bindHandler(PermissionController, 'remove')
  )

export const permissionRoutes = router
