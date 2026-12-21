import express from 'express'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { bindHandler } from '~/core/http/bind-handler'
import { CreditPackageController } from './credit-package.controller'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { CREDIT_PACKAGE_PERMISSION } from './credit-package.constants'
import {
  createCreditPackageSchema,
  updateCreditPackageSchema,
  updateCreditPackageStatusSchema
} from './credit-package.validation'

const router = express.Router()

router
  .route('/')
  .get(bindHandler(CreditPackageController, 'getList'))
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(CREDIT_PACKAGE_PERMISSION.CREATE.code),
    validateMiddleware(createCreditPackageSchema),
    bindHandler(CreditPackageController, 'create')
  )

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(CREDIT_PACKAGE_PERMISSION.LIST.code),
    bindHandler(CreditPackageController, 'listAll')
  )

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(CREDIT_PACKAGE_PERMISSION.UPDATE.code),
    validateMiddleware(updateCreditPackageSchema),
    bindHandler(CreditPackageController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(CREDIT_PACKAGE_PERMISSION.DELETE.code),
    validateMiddleware(idParamSchema),
    bindHandler(CreditPackageController, 'deleteDraft')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(CREDIT_PACKAGE_PERMISSION.UPDATE.code),
    validateMiddleware(updateCreditPackageStatusSchema),
    bindHandler(CreditPackageController, 'setStatus')
  )

export const creditPackageRoutes = router
