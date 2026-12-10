import { App, cert, getApps, initializeApp } from 'firebase-admin/app'
import { getMessaging, Messaging, FidMulticastMessage } from 'firebase-admin/messaging'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { logger } from '~/core/logging/logger'
import { ResilienceClient } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'
import {
  FCM_APP_NAME,
  FCM_DEAD_FID_ERROR_CODES,
  FCM_RETRYABLE_ERROR_CODES,
  NOTIFICATION_PROVIDER,
  WEB_PUSH_ICON_PATH
} from '../../notification.constants'
import { IPushProvider, PushPayload, PushResult } from './push.provider.interface'

@singleton()
export class FcmPushProvider implements IPushProvider {
  private app: App | null = null
  private messaging: Messaging | null = null
  private readonly resilience: ResilienceClient

  constructor(resilienceRegistry: ResilienceRegistry) {
    this.resilience = resilienceRegistry.getOrCreate(NOTIFICATION_PROVIDER.FCM, {
      timeoutMs: env.NOTIFICATION.PROVIDER_TIMEOUT_MS
    })

    const { PROJECT_ID, CLIENT_EMAIL, PRIVATE_KEY } = env.FIREBASE
    if (env.NODE_ENV === 'production' && !(PROJECT_ID && CLIENT_EMAIL && PRIVATE_KEY)) {
      logger.warn('[Notification:FCM] Firebase is not fully configured; push notifications are DISABLED')
    }
  }

  private getMessagingClient(): Messaging | null {
    if (this.messaging) return this.messaging

    const { PROJECT_ID, CLIENT_EMAIL, PRIVATE_KEY } = env.FIREBASE
    if (!PROJECT_ID || !CLIENT_EMAIL || !PRIVATE_KEY) {
      return null
    }

    const existing = getApps().find((app) => app.name === FCM_APP_NAME)
    this.app =
      existing ??
      initializeApp(
        {
          credential: cert({
            projectId: PROJECT_ID,
            clientEmail: CLIENT_EMAIL,
            privateKey: PRIVATE_KEY
          })
        },
        FCM_APP_NAME
      )

    this.messaging = getMessaging(this.app)
    return this.messaging
  }

  public async sendMulticast(payload: PushPayload): Promise<PushResult> {
    if (payload.fids.length === 0) {
      return { invalidFids: [], retryFids: [], successCount: 0, failureCount: 0 }
    }

    const messaging = this.getMessagingClient()
    if (!messaging) {
      logger.debug('[Notification:FCM] Firebase env not configured; skipping push delivery')
      return { invalidFids: [], retryFids: [], successCount: 0, failureCount: 0 }
    }

    const message: FidMulticastMessage = {
      fids: payload.fids,
      notification: {
        title: payload.title,
        body: payload.body
      },
      data: payload.data,
      android: {
        priority: 'high'
      },
      webpush: {
        notification: {
          title: payload.title,
          body: payload.body,
          icon: WEB_PUSH_ICON_PATH
        }
      }
    }

    const response = await this.resilience.execute(async () => {
      const batch = await messaging.sendEachForMulticast(message)
      // FCM reports an outage per token without throwing, which the circuit breaker would count as success
      if (batch.responses.every((item) => !item.success && FCM_RETRYABLE_ERROR_CODES.has(item.error?.code ?? ''))) {
        throw new Error(`FCM unavailable: ${batch.responses[0]?.error?.message}`)
      }
      return batch
    })

    const invalidFids: string[] = []
    const retryFids: string[] = []
    response.responses.forEach((item, index) => {
      const code = item.error?.code
      if (item.success || !code) return
      if (FCM_DEAD_FID_ERROR_CODES.has(code)) invalidFids.push(payload.fids[index])
      if (FCM_RETRYABLE_ERROR_CODES.has(code)) retryFids.push(payload.fids[index])
    })

    return {
      invalidFids,
      retryFids,
      successCount: response.successCount,
      failureCount: response.failureCount
    }
  }
}
