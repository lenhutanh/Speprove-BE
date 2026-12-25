import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { ThemeController } from './theme.controller'
import { createThemeSchema, orderThemesSchema, updateThemeSchema, updateThemeStatusSchema } from './theme.validation'

const router = express.Router()

router
  .route('/')
  .get(authMiddleware.isAuthorized, authMiddleware.hasPermission('THEME:LIST'), bindHandler(ThemeController, 'getList'))
  .post(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('THEME:CREATE'),
    validateMiddleware(createThemeSchema),
    bindHandler(ThemeController, 'createNew')
  )

router
  .route('/order')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('THEME:UPDATE'),
    validateMiddleware(orderThemesSchema),
    bindHandler(ThemeController, 'setOrder')
  )

router
  .route('/:id')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('THEME:UPDATE'),
    validateMiddleware(updateThemeSchema),
    bindHandler(ThemeController, 'update')
  )

router
  .route('/:id/status')
  .put(
    authMiddleware.isAuthorized,
    authMiddleware.hasPermission('THEME:UPDATE'),
    validateMiddleware(updateThemeStatusSchema),
    bindHandler(ThemeController, 'setStatus')
  )

export const themeRoutes = router
