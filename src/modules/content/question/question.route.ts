import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { rateLimitMiddleware } from '~/core/middlewares/rate-limiter.middleware'
import { QUESTION_IMPORT_RATE, QUESTION_MESSAGES, QUESTION_PERMISSION } from './question.constants'
import { QuestionController } from './question.controller'
import { idParamSchema } from '~/core/persistence/base.validation'
import {
  activateDraftsSchema,
  createQuestionSchema,
  getQuestionAudioSchema,
  getQuestionsSchema,
  importQuestionsSchema,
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

router
  .route('/import')
  .post(
    authMiddleware.isAuthorized,
    rateLimitMiddleware(
      QUESTION_IMPORT_RATE.LIMIT,
      QUESTION_IMPORT_RATE.WINDOW_MS,
      QUESTION_IMPORT_RATE.ACTION,
      false,
      QUESTION_MESSAGES.IMPORT_RATE
    ),
    authMiddleware.hasPermission(QUESTION_PERMISSION.CREATE.code),
    validateMiddleware(importQuestionsSchema),
    bindHandler(QuestionController, 'importContents')
  )

// Public: a learner listens to a question without signing in
router
  .route('/:id/audio')
  .get(validateMiddleware(getQuestionAudioSchema), bindHandler(QuestionController, 'getQuestionAudio'))

router
  .route('/activate-drafts')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.UPDATE.code),
    validateMiddleware(activateDraftsSchema),
    bindHandler(QuestionController, 'activateDrafts')
  )

router
  .route('/:id')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.LIST.code),
    validateMiddleware(idParamSchema),
    bindHandler(QuestionController, 'getById')
  )
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.UPDATE.code),
    validateMiddleware(updateQuestionSchema),
    bindHandler(QuestionController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(QUESTION_PERMISSION.UPDATE.code),
    validateMiddleware(idParamSchema),
    bindHandler(QuestionController, 'deleteDraft')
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
