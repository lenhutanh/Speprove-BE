import express from 'express'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import {
  createForecastSchema,
  forecastAdminQuerySchema,
  forecastQuerySchema,
  importTopicsSchema,
  setForecastStatusSchema,
  updateForecastSchema,
  importForecastSchema
} from './forecast.validation'
import { bindHandler } from '~/core/http/bind-handler'
import { ForecastController } from './forecast.controller'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { idParamSchema } from '~/core/persistence/base.validation'

const router = express.Router()

router
  .route('/')
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:CREATE'),
    validateMiddleware(createForecastSchema),
    bindHandler(ForecastController, 'createNew')
  )
  .get(
    authMiddleware.isAuthorizedOptional,
    validateMiddleware(forecastQuerySchema),
    bindHandler(ForecastController, 'getList')
  )

router
  .route('/all')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:LIST'),
    validateMiddleware(forecastAdminQuerySchema),
    bindHandler(ForecastController, 'listAll')
  )

router
  .route('/period-status')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:LIST'),
    bindHandler(ForecastController, 'getPeriodStatus')
  )

router
  .route('/import')
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:CREATE'),
    validateMiddleware(importForecastSchema),
    bindHandler(ForecastController, 'importForecast')
  )

router
  .route('/:id')
  .get(
    authMiddleware.isAuthorizedOptional,
    validateMiddleware(idParamSchema),
    bindHandler(ForecastController, 'getDetails')
  )
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:UPDATE'),
    validateMiddleware(updateForecastSchema),
    bindHandler(ForecastController, 'update')
  )
  .delete(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:DELETE'),
    validateMiddleware(idParamSchema),
    bindHandler(ForecastController, 'delete')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:UPDATE'),
    validateMiddleware(setForecastStatusSchema),
    bindHandler(ForecastController, 'setStatus')
  )

router
  .route('/:id/import-topics')
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('FORECAST:UPDATE'),
    validateMiddleware(importTopicsSchema),
    bindHandler(ForecastController, 'importTopics')
  )

export const forecastRoutes = router
