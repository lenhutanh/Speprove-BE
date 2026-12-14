import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { VOCABULARY_PERMISSION } from './vocabulary.constants'
import { VocabularyController } from './vocabulary.controller'
import {
  createVocabularySchema,
  getAllVocabularySchema,
  getVocabularyAudioSchema,
  getVocabularySchema,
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
  .route('/:id/audio')
  .get(validateMiddleware(getVocabularyAudioSchema), bindHandler(VocabularyController, 'getAudio'))

router
  .route('/:id')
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

// The frontend still calls these paths; remove them once it uses /vocabulary
const legacyRouter = express.Router()

legacyRouter
  .route('/approved')
  .get(validateMiddleware(getVocabularySchema), bindHandler(VocabularyController, 'getList'))

legacyRouter
  .route('/:id/audio')
  .get(validateMiddleware(getVocabularyAudioSchema), bindHandler(VocabularyController, 'getAudio'))

export const legacyVocabularyRoutes = legacyRouter
