import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { LearningPathController } from './learning-path.controller'
import {
  paceOptionsSchema,
  reportParamsSchema,
  reviewQuerySchema,
  saveGoalSchema,
  saveReminderSchema,
  startTestSchema,
  weekQuerySchema
} from './learning-path.validation'

const router = express.Router()

router.route('/me').get(authMiddleware.isAuthorized, bindHandler(LearningPathController, 'getMine'))

router
  .route('/goal')
  .put(authMiddleware.isAuthorized, validateMiddleware(saveGoalSchema), bindHandler(LearningPathController, 'saveGoal'))

router
  .route('/pace-options')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(paceOptionsSchema),
    bindHandler(LearningPathController, 'getPaceOptions')
  )

router.route('/progress').get(authMiddleware.isAuthorized, bindHandler(LearningPathController, 'getProgress'))

router
  .route('/week')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(weekQuerySchema),
    bindHandler(LearningPathController, 'getWeeks')
  )

router
  .route('/test')
  .post(
    authMiddleware.isAuthorized,
    validateMiddleware(startTestSchema),
    bindHandler(LearningPathController, 'startTest')
  )

router
  .route('/report/:testId')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(reportParamsSchema),
    bindHandler(LearningPathController, 'getReport')
  )

router
  .route('/session/:id/finish')
  .put(
    authMiddleware.isAuthorized,
    validateMiddleware(idParamSchema),
    bindHandler(LearningPathController, 'finishSession')
  )

router
  .route('/task/:id/swap')
  .put(authMiddleware.isAuthorized, validateMiddleware(idParamSchema), bindHandler(LearningPathController, 'swapTask'))

router
  .route('/reminder')
  .put(
    authMiddleware.isAuthorized,
    validateMiddleware(saveReminderSchema),
    bindHandler(LearningPathController, 'saveReminder')
  )

router
  .route('/review')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(reviewQuerySchema),
    bindHandler(LearningPathController, 'getReview')
  )

export const learningPathRoutes = router
