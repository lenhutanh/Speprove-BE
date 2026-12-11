import { Job } from 'bullmq'
import { inject, singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { logger } from '~/core/logging/logger'
import { BaseConsumer } from '~/core/queue/base.consumer'
import { QUEUE_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { IStorageProvider } from '../adapters/storage/storage.provider.interface'
import { FILE_JOB_NAME, FILE_LIMITS, FILE_STATUS, FILE_TOKENS, FILE_VISIBILITY } from '../file.constants'
import { IFileRepository } from '../file.repository.interface'

@singleton()
export class FileCleanupConsumer extends BaseConsumer {
  protected readonly queueName = QUEUE_NAME.FILE

  constructor(
    workerRegistry: WorkerRegistry,
    @inject(TOKENS.IFileRepository)
    private readonly fileRepository: IFileRepository,
    @inject(FILE_TOKENS.IStorageProvider)
    private readonly storageProvider: IStorageProvider
  ) {
    super(workerRegistry)
  }

  protected async process(job: Job) {
    switch (job.name) {
      case FILE_JOB_NAME.CLEANUP:
        return await this.runCleanup()

      default:
        throw new Error(`[FileCleanupConsumer] Unknown job name: ${job.name}`)
    }
  }

  public async runCleanup(): Promise<{ expired: number; purged: number }> {
    const now = Date.now()
    const pendingBefore = new Date(now - FILE_LIMITS.PENDING_TTL_MS)
    const unclaimedBefore = new Date(now - FILE_LIMITS.UNCLAIMED_TTL_MS)

    const candidates = await this.fileRepository.findCleanupCandidates(
      pendingBefore,
      unclaimedBefore,
      FILE_LIMITS.CLEANUP_BATCH_SIZE
    )

    if (candidates.length === 0) {
      return { expired: 0, purged: 0 }
    }

    const toExpire = candidates.filter((file) => file.status !== FILE_STATUS.DELETED)
    const toPurge = candidates.filter((file) => file.status === FILE_STATUS.DELETED)

    const expiredIds = new Set(await this.fileRepository.expireUnclaimed(toExpire.map((file) => file.id)))
    const expired = toExpire.filter((file) => expiredIds.has(file.id))

    for (const file of expired) {
      const bucket =
        file.status === FILE_STATUS.PENDING_UPLOAD
          ? env.STORAGE.BUCKETS.QUARANTINE
          : this.resolvePermanentBucket(file.visibility)
      await this.deleteObjectSafe(bucket, file.storageKey)
    }

    const purgedIds: string[] = []
    for (const file of toPurge) {
      const deleted = await this.deleteObjectSafe(this.resolvePermanentBucket(file.visibility), file.storageKey)
      if (deleted) {
        purgedIds.push(file.id)
      }
    }

    if (purgedIds.length > 0) {
      await this.fileRepository.deletePurgedByIds(purgedIds)
    }

    return { expired: expired.length, purged: purgedIds.length }
  }

  private resolvePermanentBucket(visibility: string): string {
    return visibility === FILE_VISIBILITY.PUBLIC ? env.STORAGE.BUCKETS.PUBLIC : env.STORAGE.BUCKETS.PRIVATE
  }

  private async deleteObjectSafe(bucket: string, key: string): Promise<boolean> {
    try {
      await this.storageProvider.deleteObject(bucket, key)
      return true
    } catch (error) {
      logger.warn({ err: error, bucket, key }, 'Failed to delete expired/purged file from storage')
      return false
    }
  }
}
