import { Job } from 'bullmq'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { AssessmentService } from '../assessment.service'
import { ScoringJobData } from './scoring-job.type'

@singleton()
export class ScoringConsumer extends BaseConsumer<ScoringJobData> {
  protected readonly queueName = QUEUE_NAME.SPEAKING

  constructor(
    workerRegistry: WorkerRegistry,
    private readonly assessmentService: AssessmentService
  ) {
    super(workerRegistry)
  }

  public startScoring(): void {
    const { CONCURRENCY, RATE_MAX, RATE_DURATION_MS } = env.SCORING
    this.start({
      concurrency: CONCURRENCY,
      ...(RATE_MAX && RATE_DURATION_MS ? { limiter: { max: RATE_MAX, duration: RATE_DURATION_MS } } : {})
    })
  }

  protected async process(job: Job<ScoringJobData>): Promise<void> {
    if (job.name !== JOB_NAME.SCORING.ATTEMPT) throw new Error(`[Scoring Consumer] Unknown job: ${job.name}`)
    await this.assessmentService.process(job.data)
  }
}
