import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '~/main/app'
import { SocketService } from '~/core/realtime/socket.service'
import { NotificationProducer } from '~/modules/notification/jobs/notification.producer'
import {
  NOTIFICATION_TOKENS,
  NOTIFICATION_KIND,
  SOCKET_NOTIFICATION_EVENTS
} from '~/modules/notification/notification.constants'
import { Notification } from '~/modules/notification/notification.model'
import { INotificationRepository } from '~/modules/notification/notification.repository.interface'
import { NotificationService } from '~/modules/notification/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'

const USER_A = '507f1f77bcf86cd799439011'
const USER_B = '507f1f77bcf86cd799439022'
const BASE = '/api/v1/notification'

describe('notification', () => {
  const emit = vi.fn()
  let app: ReturnType<typeof createApp>
  let service: NotificationService

  const as = (userId: string) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })

  const notify = (overrides: { title?: string; idempotencyKey?: string } = {}) =>
    service.notifyUser({
      userId: USER_A,
      type: NOTIFICATION_KIND.PAYMENT_SUCCEEDED,
      title: 'Payment successful',
      body: 'Added 100 credits',
      ...overrides
    })

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(SocketService, { emit, emitAndDisconnect: vi.fn() } as never)
    service = container.resolve(NotificationService)
    app = createApp()
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(async () => {
    await resetMongo()
    emit.mockReset()
  })

  afterEach(() => vi.restoreAllMocks())

  describe('creating', () => {
    it('[AC3] stores the notification and emits it to the user', async () => {
      const created = await notify()

      expect(await Notification.countDocuments({ userId: USER_A })).toBe(1)
      expect(emit).toHaveBeenCalledWith(
        USER_A,
        SOCKET_NOTIFICATION_EVENTS.NEW,
        expect.objectContaining({ id: created?.id })
      )
    })

    it('[AC3] creates and pushes once for a repeated idempotency key', async () => {
      const sendPush = vi.spyOn(container.resolve(NotificationProducer), 'sendPush')

      const first = await notify({ idempotencyKey: 'key' })
      const second = await notify({ idempotencyKey: 'key' })

      expect(second?.id).toBe(first?.id)
      expect(await Notification.countDocuments()).toBe(1)
      expect(sendPush).toHaveBeenCalledTimes(1)
    })

    it('[AC3] returns null instead of throwing when storing fails', async () => {
      const repository = container.resolve<INotificationRepository>(NOTIFICATION_TOKENS.INotificationRepository)
      vi.spyOn(repository, 'create').mockRejectedValue(new Error('Database down'))

      await expect(notify()).resolves.toBeNull()
      expect(emit).not.toHaveBeenCalled()
    })
  })

  describe('reading', () => {
    it.each([
      ['get', ''],
      ['get', '/unread-count'],
      ['patch', '/read-all'],
      ['patch', `/${USER_A}/read`]
    ] as const)('[AC4] answers 401 to an anonymous %s %s', async (method, path) => {
      await request(app)[method](`${BASE}${path}`).expect(401)
    })

    it('[AC4] counts and filters unread notifications', async () => {
      const read = await notify({ title: 'Read' })
      await notify({ title: 'Unread' })

      await request(app).patch(`${BASE}/${read!.id}/read`).set(as(USER_A)).expect(200)

      const count = await request(app).get(`${BASE}/unread-count`).set(as(USER_A)).expect(200)
      const list = await request(app).get(`${BASE}?unreadOnly=true`).set(as(USER_A)).expect(200)
      expect(count.body.data.count).toBe(1)
      expect(list.body.data.map((item: { title: string }) => item.title)).toEqual(['Unread'])
    })

    it('[AC4] marks every notification as read', async () => {
      await notify()
      await notify()

      const response = await request(app).patch(`${BASE}/read-all`).set(as(USER_A)).expect(200)

      expect(response.body.data.modifiedCount).toBe(2)
    })

    it('[AC4] answers 404 for a notification of another user and leaves it unread', async () => {
      const created = await notify()

      await request(app).patch(`${BASE}/${created!.id}/read`).set(as(USER_B)).expect(404)

      expect((await Notification.findById(created!.id))?.readAt).toBeNull()
    })

    it('[AC4] answers 422 for an invalid id', async () => {
      await request(app).patch(`${BASE}/invalid/read`).set(as(USER_A)).expect(422)
    })
  })
})
