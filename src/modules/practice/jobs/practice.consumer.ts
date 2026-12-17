import { Job } from 'bullmq'
import { singleton } from 'tsyringe'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { MockTestService } from '../mock-test/mock-test.service'
import { ReconcileService } from '../reconcile.service'
import type { AggregateMockTestJobData } from './practice.producer'

@singleton()
export class PracticeConsumer extends BaseConsumer<AggregateMockTestJobData> {
  protected readonly queueName = QUEUE_NAME.PRACTICE

  constructor(
    workerRegistry: WorkerRegistry,
    private readonly mockTestService: MockTestService,
    private readonly reconcileService: ReconcileService
  ) {
    super(workerRegistry)
  }

  protected async process(job: Job<AggregateMockTestJobData>): Promise<void> {
    switch (job.name) {
      case JOB_NAME.PRACTICE.AGGREGATE_MOCK_TEST:
        await this.mockTestService.aggregate(job.data.mockTestId)
        break
      case JOB_NAME.PRACTICE.RECONCILE:
        await this.reconcileService.run()
        break
      default:
        throw new Error(`[Practice Consumer] Unknown job: ${job.name}`)
    }
  }
}
