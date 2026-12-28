import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { VIETNAM_TIME_ZONE } from '~/core/utils/period.util'
import { REMINDER_JOB } from '../learning-path.constants'
import { PathReminderProducer } from './path-reminder.producer'

describe('PathReminderProducer', () => {
  it('schedules one repeating job, identified so a restart does not duplicate it', async () => {
    const upsertJobScheduler = vi.fn()
    const registry = { getQueue: vi.fn(() => ({ upsertJobScheduler })) } as unknown as QueueRegistry

    await new PathReminderProducer(registry).schedule()

    expect(registry.getQueue).toHaveBeenCalledWith(QUEUE_NAME.LEARNING_PATH)
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'path-reminder',
      { pattern: REMINDER_JOB.EVERY_HOUR, tz: VIETNAM_TIME_ZONE },
      expect.objectContaining({
        name: JOB_NAME.LEARNING_PATH.REMIND,
        opts: expect.objectContaining({ attempts: 1 })
      })
    )
  })
})
