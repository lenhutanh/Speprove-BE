import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { PaymentReconcileProducer } from '~/modules/billing/jobs/payment-reconcile.producer'
import { RECONCILE } from '~/modules/billing/payment/payment.constants'

describe('PaymentReconcileProducer', () => {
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
})
