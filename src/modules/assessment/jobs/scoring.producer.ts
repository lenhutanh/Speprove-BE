import { singleton } from 'tsyringe'
import { BaseProducer } from '~/core/queue/base.producer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { SCORING_JOB_ATTEMPTS } from '../assessment.constants'
import { ScoringJobData } from './scoring-job.type'

@singleton()
export class ScoringProducer extends BaseProducer {
  constructor(queueRegistry: QueueRegistry) {
    super(queueRegistry, QUEUE_NAME.SPEAKING)
  }

  public async score(data: ScoringJobData) {
    return this.addJob(JOB_NAME.SCORING.ATTEMPT, data, {
      jobId: `${data.attemptId}-${data.runs}`,
      priority: 1,
      attempts: SCORING_JOB_ATTEMPTS,
      removeOnComplete: { count: 1000 },
      removeOnFail: { count: 1000 }
    })
  }
}
