import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { BaseProducer } from '~/core/queue/base.producer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { logger } from '~/core/logging/logger'
import { worstCaseScoringMs } from '../../assessment/public'

const SCHEDULER_ID = 'practice-reconcile'

export type AggregateMockTestJobData = { mockTestId: string }

@singleton()
export class PracticeProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.PRACTICE)
  }

  public async aggregateMockTest(data: AggregateMockTestJobData) {
    return this.addJob(JOB_NAME.PRACTICE.AGGREGATE_MOCK_TEST, data, {
      jobId: `aggregate-${data.mockTestId}`,
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 }
    })
  }

  public async scheduleReconcile() {
    const worstCase = worstCaseScoringMs(env.AI_TIMEOUT_MS)
    if (env.RECONCILE.SCORING_AFTER_MS <= worstCase) {
      logger.warn(
        `[practice] RECONCILE_SCORING_AFTER_MS (${env.RECONCILE.SCORING_AFTER_MS} ms) is not above the worst-case scoring time (${worstCase} ms); a job that is still running can be failed and refunded`
      )
    }

    await this.queue.upsertJobScheduler(
      SCHEDULER_ID,
      { every: env.RECONCILE.INTERVAL_MS },
      {
        name: JOB_NAME.PRACTICE.RECONCILE,
        opts: { attempts: 1, removeOnComplete: { count: 10 }, removeOnFail: { count: 50 } }
      }
    )
  }
}
