import { Job } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { PaymentReconcileConsumer } from '~/modules/billing/jobs/payment-reconcile.consumer'
import { PaymentReconcileProducer } from '~/modules/billing/jobs/payment-reconcile.producer'
import { RECONCILE } from '~/modules/billing/payment/payment.constants'
import { PaymentService } from '~/modules/billing/payment/payment.service'

describe('payment reconcile job', () => {
  it('[AC4] schedules one repeating job every 60 seconds, identified so a restart does not duplicate it', async () => {
    const upsertJobScheduler = vi.fn()
    const registry = { getQueue: vi.fn(() => ({ upsertJobScheduler })) } as unknown as QueueRegistry

    await new PaymentReconcileProducer(registry).schedule()

    expect(registry.getQueue).toHaveBeenCalledWith(QUEUE_NAME.BILLING)
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'billing-reconcile-payments',
      { every: RECONCILE.INTERVAL_MS },
      expect.objectContaining({
        name: JOB_NAME.BILLING.RECONCILE_PAYMENTS,
        opts: expect.objectContaining({ attempts: 1 })
      })
    )
    expect(RECONCILE.INTERVAL_MS).toBe(60_000)
  })

  it('[AC4] runs the reconcile of the payment service for its job and refuses an unknown job', async () => {
    const summary = { scanned: 0, settled: 0, closed: 0, errors: 0, durationMs: 1 }
    const paymentService = { reconcilePending: vi.fn().mockResolvedValue(summary) } as unknown as PaymentService
    const consumer = new PaymentReconcileConsumer({} as WorkerRegistry, paymentService) as unknown as {
      process: (job: Job) => Promise<unknown>
    }

    expect(await consumer.process({ name: JOB_NAME.BILLING.RECONCILE_PAYMENTS } as Job)).toBe(summary)
    await expect(consumer.process({ name: 'billing:other' } as Job)).rejects.toThrow('Unknown job name')
  })
})
