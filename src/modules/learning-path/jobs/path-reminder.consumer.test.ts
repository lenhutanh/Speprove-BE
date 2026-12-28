import { Job } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { PathReminderService } from '../path-reminder.service'
import { PathReminderConsumer } from './path-reminder.consumer'

describe('PathReminderConsumer', () => {
  it('runs the reminders for its job and refuses an unknown job', async () => {
    const run = vi.fn()
    const consumer = new PathReminderConsumer(
      {} as WorkerRegistry,
      { run } as unknown as PathReminderService
    ) as unknown as {
      process: (job: Job) => Promise<void>
    }

    await consumer.process({ name: JOB_NAME.LEARNING_PATH.REMIND } as Job)
    expect(run).toHaveBeenCalledOnce()
    await expect(consumer.process({ name: 'learning-path:other' } as Job)).rejects.toThrow('Unknown job name')
  })
})
