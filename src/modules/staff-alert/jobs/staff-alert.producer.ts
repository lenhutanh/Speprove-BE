import { singleton } from 'tsyringe'
import { BaseProducer } from '~/core/queue/base.producer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { STAFF_ALERT_SCHEDULE } from '../staff-alert.constants'

const SCHEDULER_ID = 'staff-alert-check'

@singleton()
export class StaffAlertProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.STAFF_ALERT)
  }

  public async schedule(): Promise<void> {
    await this.queue.upsertJobScheduler(
      SCHEDULER_ID,
      { every: STAFF_ALERT_SCHEDULE.INTERVAL_MS },
      {
        name: JOB_NAME.STAFF_ALERT.CHECK,
        opts: {
          attempts: 1,
          removeOnComplete: { count: STAFF_ALERT_SCHEDULE.KEEP_COMPLETED_JOBS },
          removeOnFail: { count: STAFF_ALERT_SCHEDULE.KEEP_FAILED_JOBS }
        }
      }
    )
  }
}
