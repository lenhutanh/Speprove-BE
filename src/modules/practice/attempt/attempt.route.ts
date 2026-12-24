import express from 'express'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { bindHandler } from '~/core/http/bind-handler'
import { AttemptController } from './attempt.controller'
import {
  attemptQuerySchema,
  contentStatsSchema,
  createAttemptSchema,
  getLeaderboardSchema,
  getWordAudioSchema,
  practiceSummarySchema,
  shareAttemptSchema
} from './attempt.validation'
import { forecastStatsQuerySchema, idParamSchema, statsQuerySchema } from '~/core/persistence/base.validation'

const router = express.Router()

router
  .route('/')
  .post(
    authMiddleware.isAuthorized,
    validateMiddleware(createAttemptSchema),
    bindHandler(AttemptController, 'createNew')
  )
  .get(authMiddleware.isAuthorized, validateMiddleware(attemptQuerySchema), bindHandler(AttemptController, 'getList'))

router
  .route('/stats')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ATTEMPT:LIST'),
    validateMiddleware(statsQuerySchema),
    bindHandler(AttemptController, 'getStats')
  )

router
  .route('/stats/overview')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ATTEMPT:LIST'),
    validateMiddleware(forecastStatsQuerySchema),
    bindHandler(AttemptController, 'getOverview')
  )

router
  .route('/stats/content')
  .get(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('ATTEMPT:LIST'),
    validateMiddleware(contentStatsSchema),
    bindHandler(AttemptController, 'getContentStats')
  )

router
  .route('/practice-summary')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(practiceSummarySchema),
    bindHandler(AttemptController, 'getPracticeSummary')
  )

router
  .route('/leaderboard')
  .get(validateMiddleware(getLeaderboardSchema), bindHandler(AttemptController, 'getLeaderboard'))

router
  .route('/:id/share')
  .put(
    authMiddleware.isAuthorized,
    validateMiddleware(shareAttemptSchema),
    bindHandler(AttemptController, 'toggleShare')
  )

router
  .route('/:id/word-audio')
  .get(
    authMiddleware.isAuthorized,
    validateMiddleware(getWordAudioSchema),
    bindHandler(AttemptController, 'getWordAudio')
  )

router
  .route('/:id')
  .get(authMiddleware.isAuthorized, validateMiddleware(idParamSchema), bindHandler(AttemptController, 'getDetails'))

export const attemptRoutes = router
