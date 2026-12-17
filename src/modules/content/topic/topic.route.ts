import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { rateLimitMiddleware } from '~/core/middlewares/rate-limiter.middleware'
import { TOPIC_IMPORT_RATE, TOPIC_MESSAGES, TOPIC_PERMISSION } from './topic.constants'
import { TopicController } from './topic.controller'
import { idParamSchema } from '~/core/persistence/base.validation'
import {
  createTopicSchema,
  getTopicsSchema,
  importTopicsSchema,
  updateTopicSchema,
  updateTopicStatusSchema
} from './topic.validation'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.LIST.code),
    validateMiddleware(getTopicsSchema),
    bindHandler(TopicController, 'getList')
  )
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.CREATE.code),
    validateMiddleware(createTopicSchema),
    bindHandler(TopicController, 'createNew')
  )

router
  .route('/import')
  .post(
    authMiddleware.isAuthorized,
    rateLimitMiddleware(
      TOPIC_IMPORT_RATE.LIMIT,
      TOPIC_IMPORT_RATE.WINDOW_MS,
      TOPIC_IMPORT_RATE.ACTION,
      false,
      TOPIC_MESSAGES.IMPORT_RATE
    ),
    authMiddleware.hasPermission(TOPIC_PERMISSION.CREATE.code),
    validateMiddleware(importTopicsSchema),
    bindHandler(TopicController, 'importNames')
  )

router
  .route('/:id')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.LIST.code),
    validateMiddleware(idParamSchema),
    bindHandler(TopicController, 'getById')
  )
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.UPDATE.code),
    validateMiddleware(updateTopicSchema),
    bindHandler(TopicController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.UPDATE.code),
    validateMiddleware(idParamSchema),
    bindHandler(TopicController, 'deleteDraft')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.UPDATE.code),
    validateMiddleware(updateTopicStatusSchema),
    bindHandler(TopicController, 'setStatus')
  )

export const topicRoutes = router
