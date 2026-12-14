import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { QUESTION_PERMISSION } from './question.constants'
import { QuestionController } from './question.controller'
import {
  createQuestionSchema,
  getQuestionAudioSchema,
  getQuestionsSchema,
  updateQuestionSchema,
  updateQuestionStatusSchema
} from './question.validation'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.LIST.code),
    validateMiddleware(getQuestionsSchema),
    bindHandler(QuestionController, 'getList')
  )
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.CREATE.code),
    validateMiddleware(createQuestionSchema),
    bindHandler(QuestionController, 'createNew')
  )

// Public: a learner listens to a question without signing in
router
  .route('/:id/audio')
  .get(validateMiddleware(getQuestionAudioSchema), bindHandler(QuestionController, 'getQuestionAudio'))

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.UPDATE.code),
    validateMiddleware(updateQuestionSchema),
    bindHandler(QuestionController, 'update')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.UPDATE.code),
    validateMiddleware(updateQuestionStatusSchema),
    bindHandler(QuestionController, 'setStatus')
  )

export const questionRoutes = router
