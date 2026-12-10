import { Job, Worker, WorkerOptions } from 'bullmq'
import { WorkerRegistry } from './worker.registry'
import { env } from '~/config/env.config'
import { getRedisOptions } from '~/config/redis.config'
import { runWithRequestId } from '~/core/context/request-context'
import { logger } from '~/core/logging/logger'

export abstract class BaseConsumer<T = any> {
  protected abstract readonly queueName: string
  protected worker: Worker | undefined

  constructor(protected readonly workerRegistry: WorkerRegistry) {}

  public start(options: Partial<WorkerOptions> = {}): void {
    this.worker = new Worker(
      this.queueName,
      async (job: Job<T>, token?: string) => {
        logger.info(`[${this.queueName}] Processing job: ${job.name} (ID: ${job.id})`)
        const requestId = (job.data as { requestId?: string } | undefined)?.requestId ?? `job-${job.id}`
        return runWithRequestId(requestId, () => this.process(job, token))
      },
      {
        connection: getRedisOptions(`worker:${this.queueName}`, 'worker'),
        prefix: `${env.REDIS.KEY_PREFIX}:bull`,
        concurrency: 1,
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 500 },
        ...options
      }
    )

    this.worker.on('completed', (job) => {
      logger.info(`[${this.queueName}] Job ${job.id} [${job.name}] completed`)
    })

    this.worker.on('failed', (job, err) => {
      logger.error(`[${this.queueName}] Job ${job?.id} [${job?.name}] failed:`, err.message)
    })

    this.worker.on('error', (err) => {
      logger.error(`[${this.queueName}] Worker error:`, err)
    })

    this.workerRegistry.register(this.queueName, this.worker)
  }

  public async stop(): Promise<void> {
    if (this.worker) {
      await this.worker.close()
    }
  }

  protected abstract process(job: Job<T>, token?: string): Promise<any>
}
