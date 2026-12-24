import { container } from 'tsyringe'
import { env } from '~/config/env.config'
import { BrevoMailProvider } from './channels/email/brevo-mail.provider'
import { SmtpMailProvider } from './channels/email/smtp-mail.provider'
import { FcmPushProvider } from './channels/push/fcm-push.provider'
import { DeviceTokenRepository } from './device-token/device-token.repository'
import { MAIL_PROVIDER, NOTIFICATION_TOKENS } from './notification.constants'
import { NotificationRepository } from './notification.repository'

export function registerNotificationModule(): void {
  container.registerSingleton(NOTIFICATION_TOKENS.INotificationRepository, NotificationRepository)
  container.registerSingleton(NOTIFICATION_TOKENS.IDeviceTokenRepository, DeviceTokenRepository)
  if (env.MAIL.PROVIDER === MAIL_PROVIDER.SMTP) {
    container.registerSingleton(NOTIFICATION_TOKENS.IMailProvider, SmtpMailProvider)
  } else {
    container.registerSingleton(NOTIFICATION_TOKENS.IMailProvider, BrevoMailProvider)
  }
  container.registerSingleton(NOTIFICATION_TOKENS.IPushProvider, FcmPushProvider)
}
