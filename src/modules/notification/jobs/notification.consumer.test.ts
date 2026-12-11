import { DelayedError, Job, UnrecoverableError } from 'bullmq'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BrokenCircuitError } from '~/core/resilience/resilience.client'
import { IMailProvider } from '~/modules/notification/channels/email/mail.provider.interface'
import { IPushProvider } from '~/modules/notification/channels/push/push.provider.interface'
import { IDeviceTokenRepository } from '~/modules/notification/device-token/device-token.repository.interface'
import { NotificationConsumer } from '~/modules/notification/jobs/notification.consumer'
import {
  NOTIFICATION_JOB_NAME,
  NOTIFICATION_RESILIENCE,
  NOTIFICATION_KIND,
  NOTIFICATION_WORKER_CONCURRENCY
} from '~/modules/notification/notification.constants'

const worker = vi.hoisted(() => ({
  process: undefined as unknown as (job: unknown, token?: string) => Promise<unknown>,
  options: undefined as unknown as { concurrency: number }
}))

vi.mock('bullmq', async (importOriginal) => ({
  ...(await importOriginal<typeof import('bullmq')>()),
  Worker: class {
    constructor(_queue: string, process: typeof worker.process, options: typeof worker.options) {
      Object.assign(worker, { process, options })
    }
    on() {}
  }
}))

const mail = { send: vi.fn<IMailProvider['send']>() }
const push = { sendMulticast: vi.fn<IPushProvider['sendMulticast']>() }
const devices = { findFidsByUserId: vi.fn(), deleteByFids: vi.fn() }

const pushData = {
  userId: 'user-1',
  notificationId: 'notification-1',
  type: NOTIFICATION_KIND.PAYMENT_SUCCEEDED,
  title: 'Paid',
  body: 'Done'
}

const job = (name: string, data: object, timestamp = Date.now()) =>
  ({ id: '1', name, data, timestamp, moveToDelayed: vi.fn(), updateData: vi.fn() }) as unknown as Job

const otpJob = (timestamp?: number) =>
  job(NOTIFICATION_JOB_NAME.SEND_OTP, { to: 'user@example.com', subject: 'OTP', htmlContent: '123456' }, timestamp)

const pushJob = (data: object = pushData) => job(NOTIFICATION_JOB_NAME.SEND_PUSH, data)

describe('notification consumer', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    new NotificationConsumer(
      { register: vi.fn() } as never,
      mail,
      push,
      devices as unknown as IDeviceTokenRepository
    ).start()
  })

  it('[AC2] runs jobs concurrently', () => {
    expect(worker.options.concurrency).toBe(NOTIFICATION_WORKER_CONCURRENCY)
  })

  it('[AC6] does not retry a permanent provider error', async () => {
    mail.send.mockRejectedValue({ statusCode: 400 })

    await expect(worker.process(otpJob(), 'lock')).rejects.toBeInstanceOf(UnrecoverableError)
  })

  it('[AC6] delays a job while the circuit is open', async () => {
    mail.send.mockRejectedValue(new BrokenCircuitError())
    const delayed = otpJob()

    await expect(worker.process(delayed, 'lock')).rejects.toBeInstanceOf(DelayedError)
    expect(delayed.moveToDelayed).toHaveBeenCalledWith(expect.any(Number), 'lock')
  })

  it('[AC6] stops delaying a job older than the limit', async () => {
    mail.send.mockRejectedValue(new BrokenCircuitError())
    const expired = otpJob(Date.now() - NOTIFICATION_RESILIENCE.MAX_CIRCUIT_DELAY_MS)

    await expect(worker.process(expired, 'lock')).rejects.toBeInstanceOf(BrokenCircuitError)
    expect(expired.moveToDelayed).not.toHaveBeenCalled()
  })

  it('[AC5] removes unregistered devices', async () => {
    devices.findFidsByUserId.mockResolvedValue(['a', 'b'])
    push.sendMulticast.mockResolvedValue({ invalidFids: ['b'], retryFids: [], successCount: 1, failureCount: 1 })

    await worker.process(pushJob())

    expect(devices.deleteByFids).toHaveBeenCalledWith(['b'])
  })

  it('[AC6] retries only the devices that failed temporarily', async () => {
    devices.findFidsByUserId.mockResolvedValue(['a', 'b'])
    push.sendMulticast.mockResolvedValue({ invalidFids: [], retryFids: ['b'], successCount: 1, failureCount: 1 })
    const partial = pushJob()

    await expect(worker.process(partial)).rejects.toThrow()
    expect(partial.updateData).toHaveBeenCalledWith({ ...pushData, fids: ['b'] })
  })

  it('[AC5] skips a retried device that is no longer registered', async () => {
    devices.findFidsByUserId.mockResolvedValue(['a', 'b'])
    push.sendMulticast.mockResolvedValue({ invalidFids: [], retryFids: [], successCount: 1, failureCount: 0 })

    await worker.process(pushJob({ ...pushData, fids: ['b', 'removed'] }))

    expect(push.sendMulticast).toHaveBeenCalledWith(expect.objectContaining({ fids: ['b'] }))
  })
})
