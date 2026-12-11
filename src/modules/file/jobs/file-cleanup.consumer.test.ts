import { Job } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { IStorageProvider } from '~/modules/file/adapters/storage/storage.provider.interface'
import { FILE_JOB_NAME } from '~/modules/file/file.constants'
import { IFileRepository } from '~/modules/file/file.repository.interface'
import { FileCleanupConsumer } from '~/modules/file/jobs/file-cleanup.consumer'

describe('FileCleanupConsumer', () => {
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
