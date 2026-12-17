import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { SocketService } from '~/core/realtime/socket.service'
import { NOTIFICATION_KIND } from '~/modules/notification/notification.constants'
import { Notification } from '~/modules/notification/notification.model'
import { NotificationService } from '~/modules/notification/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { oid } from '../../support/practice-harness'

describe('assessment notifications', () => {
  let service: NotificationService

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(SocketService, { emit: vi.fn(), emitAndDisconnect: vi.fn() } as never)
    service = container.resolve(NotificationService)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC22a] a completed mock test notifies once, however often it is called', async () => {
    const userId = String(oid())
    const mockTestId = String(oid())

    await service.notifyMockTestCompleted({ userId, mockTestId })
    await service.notifyMockTestCompleted({ userId, mockTestId })

    const rows = await Notification.find({ userId }).lean()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ type: NOTIFICATION_KIND.MOCK_TEST_COMPLETED, refType: 'mock_test' })
    expect(String(rows[0].refId)).toBe(mockTestId)
  })

  it('[AC22a] a refund notifies once per attempt and once per mock test', async () => {
    const userId = String(oid())
    const refId = String(oid())

    await service.notifyAssessmentRefunded({ userId, refType: 'attempt', refId })
    await service.notifyAssessmentRefunded({ userId, refType: 'attempt', refId })
    await service.notifyAssessmentRefunded({ userId, refType: 'mock_test', refId })

    const rows = await Notification.find({ userId, type: NOTIFICATION_KIND.ASSESSMENT_FAILED_REFUNDED }).lean()
    expect(rows.map((row) => row.refType).sort()).toEqual(['attempt', 'mock_test'])
  })
})
