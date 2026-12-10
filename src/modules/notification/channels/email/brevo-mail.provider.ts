import { BrevoClient } from '@getbrevo/brevo'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import { NOTIFICATION_PROVIDER } from '../../notification.constants'
import { IMailProvider } from './mail.provider.interface'

@singleton()
export class BrevoMailProvider implements IMailProvider {
  private readonly client: BrevoClient
  private readonly resilience: ResilienceClient

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.client = new BrevoClient({ apiKey: env.MAIL.BREVO_API_KEY, maxRetries: 0 })
    this.resilience = resilienceRegistry.getOrCreate(NOTIFICATION_PROVIDER.BREVO, {
      timeoutMs: env.NOTIFICATION.PROVIDER_TIMEOUT_MS
    })
  }

  public async send(to: string, subject: string, htmlContent: string) {
    const email = {
      subject,
      htmlContent,
      sender: { name: env.MAIL.SENDER_NAME, email: env.MAIL.SENDER_EMAIL },
      to: [{ email: to }]
    }

    return await this.resilience.execute(({ signal }) =>
      this.client.transactionalEmails.sendTransacEmail(email, { abortSignal: signal })
    )
  }
}
