import { describe, expect, it, vi } from 'vitest'
import { QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { FILE_JOB_NAME, FILE_LIMITS } from '~/modules/file/file.constants'
import { FileCleanupProducer } from '~/modules/file/jobs/file-cleanup.producer'

describe('FileCleanupProducer', () => {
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
})
