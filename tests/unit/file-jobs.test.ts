import { Job } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { IStorageProvider } from '~/modules/file/adapters/storage/storage.provider.interface'
import { FILE_JOB_NAME, FILE_LIMITS } from '~/modules/file/file.constants'
import { IFileRepository } from '~/modules/file/file.repository.interface'
import { FileCleanupConsumer } from '~/modules/file/jobs/file-cleanup.consumer'
import { FileCleanupProducer } from '~/modules/file/jobs/file-cleanup.producer'

describe('file cleanup job', () => {
  it('[AC5] schedules one repeating cleanup, identified so a restart does not duplicate it', async () => {
    const upsertJobScheduler = vi.fn()
    const registry = { getQueue: vi.fn(() => ({ upsertJobScheduler })) } as unknown as QueueRegistry

    await new FileCleanupProducer(registry).schedule()

    expect(registry.getQueue).toHaveBeenCalledWith(QUEUE_NAME.FILE)
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'file-cleanup',
      { every: FILE_LIMITS.CLEANUP_INTERVAL_MS },
      expect.objectContaining({ name: FILE_JOB_NAME.CLEANUP, opts: expect.objectContaining({ attempts: 1 }) })
    )
  })

  it('[AC5] runs the cleanup for its job and refuses an unknown job', async () => {
    const fileRepository = { findCleanupCandidates: vi.fn().mockResolvedValue([]) } as unknown as IFileRepository
    const consumer = new FileCleanupConsumer(
      {} as WorkerRegistry,
      fileRepository,
      {} as IStorageProvider
    ) as unknown as {
      process: (job: Job) => Promise<unknown>
    }

    expect(await consumer.process({ name: FILE_JOB_NAME.CLEANUP } as Job)).toEqual({ expired: 0, purged: 0 })
    await expect(consumer.process({ name: 'file:other' } as Job)).rejects.toThrow('Unknown job name')
  })
})
