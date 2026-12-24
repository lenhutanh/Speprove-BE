import express from 'express'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { bindHandler } from '~/core/http/bind-handler'
import { ForecastQuestionController } from './forecast-question.controller'
import { forecastQuestionQuerySchema, importQuestionsSchema } from './forecast-question.validation'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'

const router = express.Router()

router
  .route('/')
  .get(
    authMiddleware.isAuthorizedOptional,
    validateMiddleware(forecastQuestionQuerySchema),
    bindHandler(ForecastQuestionController, 'getList')
  )

router
  .route('/:id')
  .get(
    authMiddleware.isAuthorizedOptional,
    validateMiddleware(idParamSchema),
    bindHandler(ForecastQuestionController, 'getDetails')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:UPDATE'),
    validateMiddleware(idParamSchema),
    bindHandler(ForecastQuestionController, 'removeQuestion')
  )

router
  .route('/topic-links/:id')
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:UPDATE'),
    validateMiddleware(idParamSchema),
    bindHandler(ForecastQuestionController, 'removeTopic')
  )

router
  .route('/import')
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:UPDATE'),
    validateMiddleware(importQuestionsSchema),
    bindHandler(ForecastQuestionController, 'importQuestions')
  )

export const forecastQuestionRoutes = router
