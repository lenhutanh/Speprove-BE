import { Job } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { PaymentReconcileConsumer } from '~/modules/billing/jobs/payment-reconcile.consumer'
import { PaymentService } from '~/modules/billing/payment/payment.service'

describe('PaymentReconcileConsumer', () => {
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
