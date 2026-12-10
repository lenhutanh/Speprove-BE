import { JobsOptions } from 'bullmq'
import { timeout, TimeoutStrategy } from 'cockatiel'
import { singleton } from 'tsyringe'
import { BaseProducer } from '~/core/queue/base.producer'
import { QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import {
  NOTIFICATION_ENQUEUE_TIMEOUT_MS,
  NOTIFICATION_JOB_NAME,
  NOTIFICATION_JOB_OPTIONS,
  NOTIFICATION_JOB_PRIORITY,
  NOTIFICATION_KEEP_FAILED_JOBS
} from '../notification.constants'
import { SendEmailJobData, SendPushJobData } from './notification-job.type'

@singleton()
export class NotificationProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.NOTIFICATION)
  }

  public async sendOtp(data: SendEmailJobData): Promise<void> {
    // The job holds the OTP code, so it must not stay in Redis once it is finished
    await this.enqueue(NOTIFICATION_JOB_NAME.SEND_OTP, data, {
      ...NOTIFICATION_JOB_OPTIONS,
      priority: NOTIFICATION_JOB_PRIORITY.OTP,
      removeOnComplete: true,
      removeOnFail: true
    })
  }

  public async sendPush(data: SendPushJobData): Promise<void> {
    await this.enqueue(NOTIFICATION_JOB_NAME.SEND_PUSH, data, {
      ...NOTIFICATION_JOB_OPTIONS,
      jobId: `push-${data.notificationId}`,
      priority: NOTIFICATION_JOB_PRIORITY.DEFAULT,
      removeOnFail: { count: NOTIFICATION_KEEP_FAILED_JOBS }
    })
  }

  // BullMQ holds add() until Redis is back, which would hang the request that sends the notification
  private async enqueue(name: string, data: object, options: JobsOptions): Promise<void> {
    await timeout(NOTIFICATION_ENQUEUE_TIMEOUT_MS, TimeoutStrategy.Aggressive).execute(() =>
      this.addJob(name, data, options)
    )
  }
}
