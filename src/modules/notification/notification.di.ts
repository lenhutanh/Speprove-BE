import { container } from 'tsyringe'
import { BrevoMailProvider } from './channels/email/brevo-mail.provider'
import { FcmPushProvider } from './channels/push/fcm-push.provider'
import { DeviceTokenRepository } from './device-token/device-token.repository'
import { NOTIFICATION_TOKENS } from './notification.constants'
import { NotificationRepository } from './notification.repository'

export function registerNotificationModule(): void {
  container.registerSingleton(NOTIFICATION_TOKENS.INotificationRepository, NotificationRepository)
  container.registerSingleton(NOTIFICATION_TOKENS.IDeviceTokenRepository, DeviceTokenRepository)
  container.registerSingleton(NOTIFICATION_TOKENS.IMailProvider, BrevoMailProvider)
  container.registerSingleton(NOTIFICATION_TOKENS.IPushProvider, FcmPushProvider)
}
