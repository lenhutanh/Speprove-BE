import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { PermissionGroupController } from './permission-group.controller'
import { createPermissionGroupSchema, updatePermissionGroupSchema } from './permission-group.validation'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION_GROUP:LIST'),
    bindHandler(PermissionGroupController, 'getList')
  )
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION_GROUP:CREATE'),
    validateMiddleware(createPermissionGroupSchema),
    bindHandler(PermissionGroupController, 'create')
  )

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION_GROUP:UPDATE'),
    validateMiddleware(updatePermissionGroupSchema),
    bindHandler(PermissionGroupController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PERMISSION_GROUP:DELETE'),
    validateMiddleware(idParamSchema),
    bindHandler(PermissionGroupController, 'remove')
  )

export const permissionGroupRoutes = router
