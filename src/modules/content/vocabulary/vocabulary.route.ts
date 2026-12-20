import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { rateLimitMiddleware } from '~/core/middlewares/rate-limiter.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { QUESTION_PERMISSION } from '../question/question.constants'
import { VOCABULARY_IMPORT_RATE, VOCABULARY_MESSAGES, VOCABULARY_PERMISSION } from './vocabulary.constants'
import { VocabularyController } from './vocabulary.controller'
import {
  createVocabularySchema,
  getAllVocabularySchema,
  getVocabularyAudioSchema,
  getVocabularyCountsSchema,
  getVocabularyQuestionsSchema,
  getVocabularySchema,
  importVocabularySchema,
  linkVocabularySchema,
  unlinkVocabularySchema,
  updateVocabularySchema,
  updateVocabularyStatusSchema
} from './vocabulary.validation'

const router = express.Router()

// Public: the words of one question and their audio, ACTIVE only
router
  .route('/')
  .get(validateMiddleware(getVocabularySchema), bindHandler(VocabularyController, 'getList'))
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.CREATE.code),
    validateMiddleware(createVocabularySchema),
    bindHandler(VocabularyController, 'createNew')
  )

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.LIST.code),
    validateMiddleware(getAllVocabularySchema),
    bindHandler(VocabularyController, 'getAll')
  )

router
  .route('/counts')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.LIST.code),
    validateMiddleware(getVocabularyCountsSchema),
    bindHandler(VocabularyController, 'getCounts')
  )

router
  .route('/links')
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.UPDATE.code),
    validateMiddleware(linkVocabularySchema),
    bindHandler(VocabularyController, 'link')
  )

router
  .route('/import')
  .post(
    authMiddleware.isAuthorized,
    rateLimitMiddleware(
      VOCABULARY_IMPORT_RATE.LIMIT,
      VOCABULARY_IMPORT_RATE.WINDOW_MS,
      VOCABULARY_IMPORT_RATE.ACTION,
      false,
      VOCABULARY_MESSAGES.IMPORT_RATE
    ),
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.CREATE.code),
    validateMiddleware(importVocabularySchema),
    bindHandler(VocabularyController, 'importWords')
  )

router
  .route('/:id/questions')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission([VOCABULARY_PERMISSION.LIST.code, QUESTION_PERMISSION.LIST.code]),
    validateMiddleware(getVocabularyQuestionsSchema),
    bindHandler(VocabularyController, 'getQuestions')
  )

router
  .route('/:id/questions/:questionId')
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.UPDATE.code),
    validateMiddleware(unlinkVocabularySchema),
    bindHandler(VocabularyController, 'unlink')
  )

router
  .route('/:id/audio')
  .get(validateMiddleware(getVocabularyAudioSchema), bindHandler(VocabularyController, 'getAudio'))

router
  .route('/:id')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.LIST.code),
    validateMiddleware(idParamSchema),
    bindHandler(VocabularyController, 'getById')
  )
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.UPDATE.code),
    validateMiddleware(updateVocabularySchema),
    bindHandler(VocabularyController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.DELETE.code),
    validateMiddleware(idParamSchema),
    bindHandler(VocabularyController, 'remove')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(VOCABULARY_PERMISSION.UPDATE.code),
    validateMiddleware(updateVocabularyStatusSchema),
    bindHandler(VocabularyController, 'setStatus')
  )

export const vocabularyRoutes = router
