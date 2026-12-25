import { Job } from 'bullmq'
import { singleton } from 'tsyringe'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { PathReminderService } from '../path-reminder.service'

@singleton()
export class PathReminderConsumer extends BaseConsumer {
  protected readonly queueName = QUEUE_NAME.LEARNING_PATH

  constructor(
    workerRegistry: WorkerRegistry,
    private readonly pathReminderService: PathReminderService
  ) {
    super(workerRegistry)
  }

  protected async process(job: Job): Promise<void> {
    if (job.name !== JOB_NAME.LEARNING_PATH.REMIND) {
      throw new Error(`[PathReminderConsumer] Unknown job name: ${job.name}`)
    }
    await this.pathReminderService.run()
  }
}
