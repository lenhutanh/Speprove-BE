import { beforeEach, describe, expect, it, vi } from 'vitest'
import { TaskCancelledError } from '~/core/resilience/resilience.client'
import { NotificationProducer } from '~/modules/notification/jobs/notification.producer'
import {
  NOTIFICATION_JOB_NAME,
  NOTIFICATION_RESILIENCE,
  NOTIFICATION_KIND
} from '~/modules/notification/notification.constants'

const pushData = {
  userId: 'user-1',
  notificationId: 'notification-1',
  type: NOTIFICATION_KIND.PAYMENT_SUCCEEDED,
  title: 'Paid',
  body: 'Done'
}

describe('notification producer', () => {
  const add = vi.fn()
  const producer = new NotificationProducer({ getQueue: () => ({ add }) } as never)

  beforeEach(() => {
    add.mockReset()
  })

  it('[AC2] queues an OTP first in line and does not keep it after failure', async () => {
    await producer.sendOtp({ to: 'user@example.com', subject: 'OTP', htmlContent: '123456' })

    expect(add).toHaveBeenCalledWith(
      NOTIFICATION_JOB_NAME.SEND_OTP,
      expect.anything(),
      expect.objectContaining({
        priority: 1,
        removeOnComplete: true,
        removeOnFail: true,
        attempts: NOTIFICATION_RESILIENCE.JOB_ATTEMPTS
      })
    )
  })

  it('[AC6] gives up when the queue does not answer', async () => {
    add.mockReturnValue(new Promise(() => undefined))

    await expect(producer.sendPush(pushData)).rejects.toBeInstanceOf(TaskCancelledError)
  })

  it('[AC3] queues one push job per notification', async () => {
    await producer.sendPush(pushData)

    expect(add.mock.calls[0][2]).toMatchObject({ jobId: 'push-notification-1' })
  })
})
