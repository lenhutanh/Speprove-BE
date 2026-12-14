import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { TOPIC_PERMISSION } from './topic.constants'
import { TopicController } from './topic.controller'
import { createTopicSchema, getTopicsSchema, updateTopicSchema, updateTopicStatusSchema } from './topic.validation'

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
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission(TOPIC_PERMISSION.UPDATE.code),
    validateMiddleware(updateTopicSchema),
    bindHandler(TopicController, 'update')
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
