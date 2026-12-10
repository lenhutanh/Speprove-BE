import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { DeviceTokenController } from './device-token.controller'
import { registerDeviceTokenSchema, removeDeviceTokenSchema } from './device-token.validation'

const router = express.Router()

router.use(authMiddleware.isAuthorized)

router
  .route('/')
  .post(validateMiddleware(registerDeviceTokenSchema), bindHandler(DeviceTokenController, 'register'))
  .delete(validateMiddleware(removeDeviceTokenSchema), bindHandler(DeviceTokenController, 'remove'))

export const deviceTokenRoutes = router
