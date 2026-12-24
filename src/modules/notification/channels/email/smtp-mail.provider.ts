import { createTransport } from 'nodemailer'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { IMPLICIT_TLS_PORTS, NOTIFICATION_PROVIDER } from '../../notification.constants'
import { IMailProvider } from './mail.provider.interface'

/** Works with every service that has SMTP (Resend, Gmail, ...): only the environment changes. */
@singleton()
export class SmtpMailProvider implements IMailProvider {
  private readonly transport: ReturnType<typeof createTransport>
  private readonly resilience: ResilienceClient

  constructor(resilienceRegistry: ResilienceRegistry) {
    const { HOST, PORT, USER, PASSWORD } = env.MAIL.SMTP
    const timeoutMs = env.NOTIFICATION.PROVIDER_TIMEOUT_MS

    this.transport = createTransport({
      host: HOST,
      port: PORT,
      secure: IMPLICIT_TLS_PORTS.has(PORT),
      requireTLS: true,
      auth: { user: USER, pass: PASSWORD },
      // A send cannot be aborted, so the connection must end by itself after the timeout of the policy
      connectionTimeout: timeoutMs,
      greetingTimeout: timeoutMs,
      socketTimeout: timeoutMs
    })
    this.resilience = resilienceRegistry.getOrCreate(NOTIFICATION_PROVIDER.SMTP, { timeoutMs })
  }

  public async send(to: string, subject: string, htmlContent: string) {
    return await this.resilience.execute(() =>
      this.transport.sendMail({
        from: { name: env.MAIL.SENDER_NAME, address: env.MAIL.SENDER_EMAIL },
        to,
        subject,
        html: htmlContent
      })
    )
  }
}
