import express from 'express'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { bindHandler } from '~/core/http/bind-handler'
import { CreditPackageController } from './credit-package.controller'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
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
    authMiddleware.hasPermission('CREDIT_PACKAGE:CREATE'),
    validateMiddleware(createCreditPackageSchema),
    bindHandler(CreditPackageController, 'create')
  )

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('CREDIT_PACKAGE:LIST'),
    bindHandler(CreditPackageController, 'listAll')
  )

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('CREDIT_PACKAGE:UPDATE'),
    validateMiddleware(updateCreditPackageSchema),
    bindHandler(CreditPackageController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('CREDIT_PACKAGE:DELETE'),
    validateMiddleware(idParamSchema),
    bindHandler(CreditPackageController, 'deleteDraft')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('CREDIT_PACKAGE:UPDATE'),
    validateMiddleware(updateCreditPackageStatusSchema),
    bindHandler(CreditPackageController, 'setStatus')
  )

export const creditPackageRoutes = router
