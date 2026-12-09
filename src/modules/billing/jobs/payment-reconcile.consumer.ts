import { Job } from 'bullmq'
import { singleton } from 'tsyringe'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { PaymentService } from '../payment/payment.service'

@singleton()
export class PaymentReconcileConsumer extends BaseConsumer {
  protected readonly queueName = QUEUE_NAME.BILLING

  constructor(
    workerRegistry: WorkerRegistry,
    private readonly paymentService: PaymentService
  ) {
    super(workerRegistry)
  }

  protected async process(job: Job) {
    switch (job.name) {
      case JOB_NAME.BILLING.RECONCILE_PAYMENTS:
        return await this.paymentService.reconcilePending()

      default:
        throw new Error(`[PaymentReconcileConsumer] Unknown job name: ${job.name}`)
    }
  }
}
