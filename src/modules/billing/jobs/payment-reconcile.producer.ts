import { singleton } from 'tsyringe'
import { BaseProducer } from '~/core/queue/base.producer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { RECONCILE } from '../payment/payment.constants'

const SCHEDULER_ID = 'billing-reconcile-payments'

@singleton()
export class PaymentReconcileProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.BILLING)
  }

  public async schedule(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SCHEDULER_ID,
      { every: RECONCILE.INTERVAL_MS },
      {
        name: JOB_NAME.BILLING.RECONCILE_PAYMENTS,
        opts: {
          attempts: 1,
          removeOnComplete: { count: RECONCILE.KEEP_COMPLETED_JOBS },
          removeOnFail: { count: RECONCILE.KEEP_FAILED_JOBS }
        }
      }
    )
  }
}
