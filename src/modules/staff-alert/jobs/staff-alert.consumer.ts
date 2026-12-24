import { Job } from 'bullmq'
import { singleton } from 'tsyringe'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { StaffAlertService } from '../staff-alert.service'

@singleton()
export class StaffAlertConsumer extends BaseConsumer {
  protected readonly queueName = QUEUE_NAME.STAFF_ALERT

  constructor(
    workerRegistry: WorkerRegistry,
    private readonly staffAlertService: StaffAlertService
  ) {
    super(workerRegistry)
  }

  protected async process(job: Job): Promise<void> {
    if (job.name !== JOB_NAME.STAFF_ALERT.CHECK) {
      throw new Error(`[StaffAlertConsumer] Unknown job name: ${job.name}`)
    }
    await this.staffAlertService.run()
  }
}
