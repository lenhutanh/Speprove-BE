import { DelayedError, Job, UnrecoverableError, WorkerOptions } from 'bullmq'
import { inject, singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { IMailProvider } from '../channels/email/mail.provider.interface'
import { IPushProvider } from '../channels/push/push.provider.interface'
import { isPermanentProviderError } from '~/core/resilience/provider-error.util'
import { BrokenCircuitError, CIRCUIT_DEFAULTS } from '~/core/resilience/resilience.client'
import { IDeviceTokenRepository } from '../device-token/device-token.repository.interface'
import {
  NOTIFICATION_JOB_NAME,
  NOTIFICATION_RESILIENCE,
  NOTIFICATION_TOKENS,
  NOTIFICATION_WORKER_CONCURRENCY
} from '../notification.constants'
import { SendEmailJobData, SendPushJobData } from './notification-job.type'

@singleton()
export class NotificationConsumer extends BaseConsumer {
  protected readonly queueName = QUEUE_NAME.NOTIFICATION

  constructor(
    workerRegistry: WorkerRegistry,
    @inject(NOTIFICATION_TOKENS.IMailProvider) private readonly mailProvider: IMailProvider,
    @inject(NOTIFICATION_TOKENS.IPushProvider) private readonly pushProvider: IPushProvider,
    @inject(NOTIFICATION_TOKENS.IDeviceTokenRepository)
    private readonly deviceTokenRepository: IDeviceTokenRepository
  ) {
    super(workerRegistry)
  }

  public override start(options: Partial<WorkerOptions> = {}): void {
    super.start({ concurrency: NOTIFICATION_WORKER_CONCURRENCY, ...options })
  }

  protected async process(job: Job, token?: string): Promise<unknown> {
    switch (job.name) {
      case NOTIFICATION_JOB_NAME.SEND_OTP:
        return await this.executeChannel(job, token, 'email', () => this.handleSendEmail(job.data as SendEmailJobData))

      case NOTIFICATION_JOB_NAME.SEND_PUSH:
        return await this.executeChannel(job, token, 'FCM', () => this.handleSendPush(job))

      default:
        throw new UnrecoverableError(`[NotificationConsumer] Unknown job name: ${job.name}`)
    }
  }

  private async handleSendEmail(data: SendEmailJobData): Promise<unknown> {
    return await this.mailProvider.send(data.to, data.subject, data.htmlContent)
  }

  private async handleSendPush(job: Job): Promise<unknown> {
    const data = job.data as SendPushJobData
    const registered = await this.deviceTokenRepository.findFidsByUserId(data.userId)
    const fids = data.fids ? registered.filter((item) => data.fids!.includes(item)) : registered
    if (fids.length === 0) return { skipped: true }

    const result = await this.pushProvider.sendMulticast({
      fids,
      title: data.title,
      body: data.body,
      data: {
        type: data.type,
        notificationId: data.notificationId,
        ...(data.refType && { refType: data.refType }),
        ...(data.refId && { refId: data.refId }),
        ...(data.refCode && { refCode: data.refCode })
      }
    })

    if (result.invalidFids.length > 0) {
      await this.deviceTokenRepository.deleteByFids(result.invalidFids)
      logger.info('[NotificationConsumer] Removed dead FCM installation IDs', {
        userId: data.userId,
        count: result.invalidFids.length
      })
    }

    if (result.retryFids.length > 0) {
      await job.updateData({ ...data, fids: result.retryFids })
      throw new Error(`[NotificationConsumer] FCM could not reach ${result.retryFids.length} device(s)`)
    }

    return result
  }

  private async executeChannel<T>(
    job: Job,
    token: string | undefined,
    channel: string,
    fn: () => Promise<T>
  ): Promise<T> {
    try {
      return await fn()
    } catch (error) {
      if (error instanceof BrokenCircuitError) {
        if (token && Date.now() - job.timestamp < NOTIFICATION_RESILIENCE.MAX_CIRCUIT_DELAY_MS) {
          await job.moveToDelayed(Date.now() + CIRCUIT_DEFAULTS.HALF_OPEN_AFTER_MS, token)
          throw new DelayedError()
        }
        throw error
      }
      if (isPermanentProviderError(error)) {
        throw new UnrecoverableError(
          `[NotificationConsumer] Permanent ${channel} error: ${error instanceof Error ? error.message : String(error)}`
        )
      }
      throw error
    }
  }
}
