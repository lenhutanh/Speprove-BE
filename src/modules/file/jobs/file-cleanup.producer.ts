import { singleton } from 'tsyringe'
import { BaseProducer } from '~/core/queue/base.producer'
import { QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { FILE_JOB_NAME, FILE_LIMITS } from '../file.constants'

const SCHEDULER_ID = 'file-cleanup'
const KEEP_COMPLETED_JOBS = 10
const KEEP_FAILED_JOBS = 50

@singleton()
export class FileCleanupProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.FILE)
  }

  public async schedule(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SCHEDULER_ID,
      { every: FILE_LIMITS.CLEANUP_INTERVAL_MS },
      {
        name: FILE_JOB_NAME.CLEANUP,
        opts: {
          attempts: 1,
          removeOnComplete: { count: KEEP_COMPLETED_JOBS },
          removeOnFail: { count: KEEP_FAILED_JOBS }
        }
      }
    )
  }
}
