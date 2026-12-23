import express from 'express'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { adminCreditLogListSchema, getListCreditLogSchema } from './credit-log.validation'
import { bindHandler } from '~/core/http/bind-handler'
import { CreditLogController } from './credit-log.controller'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(getListCreditLogSchema),
    bindHandler(CreditLogController, 'getList')
  )

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('CREDIT_LOG:LIST'),
    validateMiddleware(adminCreditLogListSchema),
    bindHandler(CreditLogController, 'getListForAdmin')
  )

export const creditLogRoutes = router
