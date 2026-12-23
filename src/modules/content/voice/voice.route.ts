import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'
import { VoiceController } from './voice.controller'
import { createVoiceSchema, updateVoiceSchema, updateVoiceStatusSchema, voiceListQuerySchema } from './voice.validation'

const router = express.Router()

router
  .route('/')
  .get(bindHandler(VoiceController, 'getList'))
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:CREATE'),
    validateMiddleware(createVoiceSchema),
    bindHandler(VoiceController, 'createNew')
  )

router.route('/default').get(bindHandler(VoiceController, 'getDefault'))

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:LIST'),
    validateMiddleware(voiceListQuerySchema),
    bindHandler(VoiceController, 'listAll')
  )

router
  .route('/engine-voices')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:LIST'),
    bindHandler(VoiceController, 'listEngineVoices')
  )

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:UPDATE'),
    validateMiddleware(updateVoiceSchema),
    bindHandler(VoiceController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:DELETE'),
    validateMiddleware(idParamSchema),
    bindHandler(VoiceController, 'deleteDraft')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:UPDATE'),
    validateMiddleware(updateVoiceStatusSchema),
    bindHandler(VoiceController, 'setStatus')
  )

router
  .route('/:id/default')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('VOICE:UPDATE'),
    validateMiddleware(idParamSchema),
    bindHandler(VoiceController, 'setDefault')
  )

router.route('/:id/sample-audio').get(validateMiddleware(idParamSchema), bindHandler(VoiceController, 'getSampleAudio'))

export const voiceRoutes = router
