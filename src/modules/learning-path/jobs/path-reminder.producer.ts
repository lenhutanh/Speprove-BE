import { singleton } from 'tsyringe'
import { BaseProducer } from '~/core/queue/base.producer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { VIETNAM_TIME_ZONE } from '~/core/utils/period.util'
import { REMINDER_JOB } from '../learning-path.constants'

const SCHEDULER_ID = 'path-reminder'

@singleton()
export class PathReminderProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.LEARNING_PATH)
  }

  public async schedule(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SCHEDULER_ID,
      { pattern: REMINDER_JOB.EVERY_HOUR, tz: VIETNAM_TIME_ZONE },
      {
        name: JOB_NAME.LEARNING_PATH.REMIND,
        opts: {
          attempts: 1,
          removeOnComplete: { count: REMINDER_JOB.KEEP_COMPLETED_JOBS },
          removeOnFail: { count: REMINDER_JOB.KEEP_FAILED_JOBS }
        }
      }
    )
  }
}
