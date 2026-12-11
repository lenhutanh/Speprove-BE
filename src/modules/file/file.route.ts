import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { idParamSchema } from '~/core/persistence/base.validation'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { FileController } from './file.controller'
import { initUploadSchema } from './file.validation'

const router = express.Router()

router
  .route('/uploads')
  .post(authMiddleware.isAuthorized, validateMiddleware(initUploadSchema), bindHandler(FileController, 'initUpload'))

router
  .route('/:id/complete')
  .post(authMiddleware.isAuthorized, validateMiddleware(idParamSchema), bindHandler(FileController, 'completeUpload'))

router
  .route('/:id')
  .get(authMiddleware.isAuthorized, validateMiddleware(idParamSchema), bindHandler(FileController, 'getById'))

export const fileRoutes = router
