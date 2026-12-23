import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { PaymentController } from './payment.controller'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { createPaymentSchema, paymentListSchema, paymentSummarySchema } from './payment.validation'
import { idParamSchema, statsQuerySchema } from '~/core/persistence/base.validation'

const router = express.Router()

router.route('/webhook/payos').post(bindHandler(PaymentController, 'webhookPayOS'))

router
  .route('/')
  .post(authMiddleware.isAuthorized, validateMiddleware(createPaymentSchema), bindHandler(PaymentController, 'create'))

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PAYMENT:LIST'),
    validateMiddleware(paymentListSchema),
    bindHandler(PaymentController, 'getListForAdmin')
  )

router
  .route('/summary')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PAYMENT:LIST'),
    validateMiddleware(paymentSummarySchema),
    bindHandler(PaymentController, 'getSummary')
  )

router
  .route('/stats')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PAYMENT:LIST'),
    validateMiddleware(statsQuerySchema),
    bindHandler(PaymentController, 'getStats')
  )

router
  .route('/:id/recheck')
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PAYMENT:UPDATE'),
    validateMiddleware(idParamSchema),
    bindHandler(PaymentController, 'recheck')
  )

router
  .route('/:id')
  .get(authMiddleware.isAuthorized, validateMiddleware(idParamSchema), bindHandler(PaymentController, 'getDetails'))

export const paymentRoutes = router
