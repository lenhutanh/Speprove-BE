import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { AccountController } from './account.controller'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema, statsQuerySchema } from '~/core/persistence/base.validation'
import {
  accountListSchema,
  updateAccountGroupSchema,
  updateAccountStatusSchema,
  updateProfileSchema,
  updateSelectedVoiceSchema
} from './account.validation'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ACCOUNT:LIST'),
    validateMiddleware(accountListSchema),
    bindHandler(AccountController, 'getList')
  )

router
  .route('/stats')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ACCOUNT:LIST'),
    validateMiddleware(statsQuerySchema),
    bindHandler(AccountController, 'getStats')
  )

router.route('/me').get(authMiddleware.isAuthorized, bindHandler(AccountController, 'getMe'))

router.put(
  '/update-profile',
  authMiddleware.isAuthorized,
  validateMiddleware(updateProfileSchema),
  bindHandler(AccountController, 'updateProfile')
)

router
  .route('/select-voice')
  .put(
    authMiddleware.isAuthorized,
    validateMiddleware(updateSelectedVoiceSchema),
    bindHandler(AccountController, 'updateSelectedVoice')
  )

router
  .route('/:id')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ACCOUNT:VIEW'),
    validateMiddleware(idParamSchema),
    bindHandler(AccountController, 'getById')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ACCOUNT:DELETE'),
    validateMiddleware(idParamSchema),
    bindHandler(AccountController, 'remove')
  )

router.patch(
  '/:id/status',
  authMiddleware.isAuthorized,
  authMiddleware.hasPermission('ACCOUNT:UPDATE_STATUS'),
  validateMiddleware(updateAccountStatusSchema),
  bindHandler(AccountController, 'updateStatus')
)

router.patch(
  '/:id/group',
  authMiddleware.isAuthorized,
  authMiddleware.hasPermission('ACCOUNT:ASSIGN_GROUP'),
  validateMiddleware(updateAccountGroupSchema),
  bindHandler(AccountController, 'updateGroup')
)

export const accountRoutes = router
