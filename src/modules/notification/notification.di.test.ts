import { container } from 'tsyringe'
import { afterEach, describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { BrevoMailProvider } from './channels/email/brevo-mail.provider'
import { SmtpMailProvider } from './channels/email/smtp-mail.provider'
import { MAIL_PROVIDER, NOTIFICATION_TOKENS } from './notification.constants'
import { registerNotificationModule } from './notification.di'

describe('mail provider of the notification module', () => {
  const original = { ...env.MAIL, SMTP: { ...env.MAIL.SMTP } }
  afterEach(() => {
    Object.assign(env.MAIL, original)
    container.reset()
  })

  it('is Brevo unless the environment says otherwise', () => {
    expect(env.MAIL.PROVIDER).toBe(MAIL_PROVIDER.BREVO)
  })

  it.each([
    [MAIL_PROVIDER.BREVO, BrevoMailProvider],
    [MAIL_PROVIDER.SMTP, SmtpMailProvider]
  ])('uses the provider named by MAIL_PROVIDER=%s', (name, provider) => {
    env.MAIL.PROVIDER = name
    env.MAIL.SMTP.HOST = 'smtp.example.com'

    registerNotificationModule()

    expect(container.resolve(NOTIFICATION_TOKENS.IMailProvider)).toBeInstanceOf(provider)
  })
})
