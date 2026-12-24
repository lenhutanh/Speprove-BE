import { Job } from 'bullmq'
import { describe, expect, it, vi } from 'vitest'
import { JOB_NAME } from '~/core/queue/queue.constants'
import { WorkerRegistry } from '~/core/queue/worker.registry'
import { StaffAlertService } from '../staff-alert.service'
import { StaffAlertConsumer } from './staff-alert.consumer'

describe('StaffAlertConsumer', () => {
  it('runs the check for its job and refuses an unknown job', async () => {
    const run = vi.fn()
    const consumer = new StaffAlertConsumer(
      {} as WorkerRegistry,
      { run } as unknown as StaffAlertService
    ) as unknown as {
      process: (job: Job) => Promise<void>
    }

    await consumer.process({ name: JOB_NAME.STAFF_ALERT.CHECK } as Job)
    expect(run).toHaveBeenCalledOnce()
    await expect(consumer.process({ name: 'staff-alert:other' } as Job)).rejects.toThrow('Unknown job name')
  })
})
