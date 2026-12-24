import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME, QUEUE_NAME } from '~/core/queue/queue.constants'
import { QueueRegistry } from '~/core/queue/queue.registry'
import { STAFF_ALERT_SCHEDULE } from '../staff-alert.constants'
import { StaffAlertProducer } from './staff-alert.producer'

describe('StaffAlertProducer', () => {
  it('schedules one repeating job, identified so a restart does not duplicate it', async () => {
    const upsertJobScheduler = vi.fn()
    const registry = { getQueue: vi.fn(() => ({ upsertJobScheduler })) } as unknown as QueueRegistry

    await new StaffAlertProducer(registry).schedule()

    expect(registry.getQueue).toHaveBeenCalledWith(QUEUE_NAME.STAFF_ALERT)
    expect(upsertJobScheduler).toHaveBeenCalledWith(
      'staff-alert-check',
      { every: STAFF_ALERT_SCHEDULE.INTERVAL_MS },
      expect.objectContaining({
        name: JOB_NAME.STAFF_ALERT.CHECK,
        opts: expect.objectContaining({ attempts: 1 })
      })
    )
  })
})
