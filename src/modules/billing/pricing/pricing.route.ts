import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { PricingController } from './pricing.controller'
import { updatePricingSchema } from './pricing.validation'

const router = express.Router()

router.route('/').get(bindHandler(PricingController, 'getList'))

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('PRICING:UPDATE'),
    validateMiddleware(updatePricingSchema),
    bindHandler(PricingController, 'update')
  )

export const pricingRoutes = router
