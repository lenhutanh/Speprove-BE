import express from 'express'
import { bindHandler } from '~/core/http/bind-handler'
import { authMiddleware } from '~/core/middlewares/auth.middleware'
import { validateMiddleware } from '~/core/middlewares/validate.middleware'
import { NotificationController } from './notification.controller'
import { getListNotificationSchema, notificationIdParamSchema } from './notification.validation'

const router = express.Router()

router.use(authMiddleware.isAuthorized)

router.get('/', validateMiddleware(getListNotificationSchema), bindHandler(NotificationController, 'getList'))
router.get('/unread-count', bindHandler(NotificationController, 'getUnreadCount'))
router.patch('/read-all', bindHandler(NotificationController, 'markAllAsRead'))
router.patch(
  '/:id/read',
  validateMiddleware(notificationIdParamSchema),
  bindHandler(NotificationController, 'markAsRead')
)

export const notificationRoutes = router
