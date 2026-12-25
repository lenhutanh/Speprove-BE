import { describe, expect, it, vi } from 'vitest'
import { LEVEL_TEST_TYPE, MOCK_TEST_TYPE } from './mock-test/mock-test.constants'
import { Notifier } from './notifier.service'
import { SOCKET_EVENTS } from './practice.constants'

const build = () => {
  const socket = { emit: vi.fn() }
  const notifications = {
    notifyMockTestCompleted: vi.fn(),
    notifyLevelTestFailed: vi.fn(),
    notifyAssessmentRefunded: vi.fn()
  }
  return { socket, notifications, notifier: new Notifier(socket as never, notifications as never) }
}

describe('Notifier', () => {
  it('[AC22] sends the attempt status with the ordered stage list to its owner', () => {
    const { socket, notifier } = build()
    const stages = [
      { name: 'ASR', status: 'DONE' },
      { name: 'PRONUNCIATION', status: 'RUNNING' },
      { name: 'JUDGE', status: 'PENDING' }
    ]

    notifier.attempt({ id: 'a1', userId: 'u1', questionId: 'q1', mockTestId: null, status: 'SCORING' }, stages as never)

    expect(socket.emit).toHaveBeenCalledWith('u1', SOCKET_EVENTS.ATTEMPT_UPDATED, {
      attemptId: 'a1',
      questionId: 'q1',
      mockTestId: undefined,
      status: 'SCORING',
      stages
    })
  })

  it('[AC22] leaves the stage list out when none is given', () => {
    const { socket, notifier } = build()

    notifier.attempt({ id: 'a1', userId: 'u1', questionId: 'q1', mockTestId: 'm1', status: 'DONE' })

    expect(socket.emit.mock.calls[0][2]).toEqual({
      attemptId: 'a1',
      questionId: 'q1',
      mockTestId: 'm1',
      status: 'DONE'
    })
  })

  it('[AC22] sends the mock test status to its owner', () => {
    const { socket, notifier } = build()

    notifier.mockTest({ id: 'm1', userId: 'u1', status: 'COMPLETED' })

    expect(socket.emit).toHaveBeenCalledWith('u1', SOCKET_EVENTS.MOCK_TEST_UPDATED, {
      mockTestId: 'm1',
      status: 'COMPLETED'
    })
  })

  it('[AC22a] hands the persistent notifications to the notification module', async () => {
    const { notifications, notifier } = build()

    await notifier.mockTestCompleted({ id: 'm1', userId: 'u1', type: MOCK_TEST_TYPE.FULL_TEST })
    await notifier.mockTestCompleted({ id: 'm2', userId: 'u1', type: LEVEL_TEST_TYPE.PLACEMENT })
    await notifier.mockTestCompleted({ id: 'm4', userId: 'u1', type: LEVEL_TEST_TYPE.MINI })
    await notifier.levelTestFailed({ id: 'm3', userId: 'u1' })
    await notifier.refunded('attempt', 'a1', 'u1')

    expect(notifications.notifyMockTestCompleted.mock.calls).toEqual([
      [{ userId: 'u1', mockTestId: 'm1', kind: 'mock' }],
      [{ userId: 'u1', mockTestId: 'm2', kind: 'level' }],
      [{ userId: 'u1', mockTestId: 'm4', kind: 'stage' }]
    ])
    expect(notifications.notifyLevelTestFailed).toHaveBeenCalledWith({ userId: 'u1', mockTestId: 'm3' })
    expect(notifications.notifyAssessmentRefunded).toHaveBeenCalledWith({
      userId: 'u1',
      refType: 'attempt',
      refId: 'a1'
    })
  })
})
