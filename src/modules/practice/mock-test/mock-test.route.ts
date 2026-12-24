import express from 'express'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { createMockTestSchema, mockTestQuerySchema, saveMockTestNoteSchema } from './mock-test.validation'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { bindHandler } from '~/core/http/bind-handler'
import { MockTestController } from './mock-test.controller'
import { forecastStatsQuerySchema, idParamSchema } from '~/core/persistence/base.validation'

const router = express.Router()

router
  .route('/')
  .post(
    authMiddleware.isAuthorized,
    validateMiddleware(createMockTestSchema),
    bindHandler(MockTestController, 'createNew')
  )
  .get(authMiddleware.isAuthorized, validateMiddleware(mockTestQuerySchema), bindHandler(MockTestController, 'getList'))

router
  .route('/stats')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ATTEMPT:LIST'),
    validateMiddleware(forecastStatsQuerySchema),
    bindHandler(MockTestController, 'getStats')
  )

router.route('/active-session').get(authMiddleware.isAuthorized, bindHandler(MockTestController, 'getActiveSession'))

router
  .route('/:id/current-question')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(idParamSchema),
    bindHandler(MockTestController, 'getCurrentQuestion')
  )

router
  .route('/:id/note')
  .put(
    authMiddleware.isAuthorized,
    validateMiddleware(saveMockTestNoteSchema),
    bindHandler(MockTestController, 'saveNote')
  )

router
  .route('/:id')
  .get(authMiddleware.isAuthorized, validateMiddleware(idParamSchema), bindHandler(MockTestController, 'getDetails'))

export const mockTestRoutes = router
