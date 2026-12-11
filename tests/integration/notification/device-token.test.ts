import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '~/main/app'
import { SocketService } from '~/core/realtime/socket.service'
import { SessionService } from '~/modules/auth/public'
import { DeviceToken } from '~/modules/notification/device-token/device-token.model'
import { DEVICE_PLATFORM, MAX_DEVICES_PER_USER } from '~/modules/notification/notification.constants'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'

const USER_A = '507f1f77bcf86cd799439011'
const USER_B = '507f1f77bcf86cd799439022'
const BASE = '/api/v1/notification'

describe('device token', () => {
  let app: ReturnType<typeof createApp>

  const as = (userId: string) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })

  const registerDevice = (userId: string, fid: string, deviceId?: string) =>
    request(app)
      .post(`${BASE}/device-token`)
      .set(as(userId))
      .send({ fid, platform: DEVICE_PLATFORM.ANDROID, deviceId })
      .expect(200)

  const fidsOf = async (userId: string) => (await DeviceToken.find({ userId })).map((device) => device.fid)

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(SocketService, { emit: vi.fn(), emitAndDisconnect: vi.fn() } as never)
    app = createApp()
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(resetMongo)

  it.each(['post', 'delete'] as const)('[AC5] answers 401 to an anonymous %s', async (method) => {
    await request(app)[method](`${BASE}/device-token`).expect(401)
  })

  describe('devices', () => {
    it('[AC5] replaces the installation ID of a known device', async () => {
      await registerDevice(USER_A, 'old', 'pixel')
      await registerDevice(USER_A, 'new', 'pixel')

      expect(await fidsOf(USER_A)).toEqual(['new'])
    })

    it('[AC5] moves an installation ID to the account that registers it last', async () => {
      await registerDevice(USER_A, 'shared')
      await registerDevice(USER_B, 'shared')

      expect(await fidsOf(USER_A)).toEqual([])
      expect(await fidsOf(USER_B)).toEqual(['shared'])
    })

    it('[AC5] removes a device for its owner only', async () => {
      await registerDevice(USER_A, 'mine')

      await request(app).delete(`${BASE}/device-token`).set(as(USER_B)).send({ fid: 'mine' }).expect(200)
      expect(await fidsOf(USER_A)).toEqual(['mine'])

      await request(app).delete(`${BASE}/device-token`).set(as(USER_A)).send({ fid: 'mine' }).expect(200)
      expect(await fidsOf(USER_A)).toEqual([])
    })

    it('[AC5] answers 422 for an unknown platform', async () => {
      await request(app).post(`${BASE}/device-token`).set(as(USER_A)).send({ fid: 'a', platform: 'IOS' }).expect(422)
    })

    it('[AC5] keeps only the most recently active devices', async () => {
      for (let i = 0; i <= MAX_DEVICES_PER_USER; i++) {
        await registerDevice(USER_A, `fid-${i}`)
      }

      const fids = await fidsOf(USER_A)
      expect(fids).toHaveLength(MAX_DEVICES_PER_USER)
      expect(fids).not.toContain('fid-0')
    })
  })

  describe('devices and sessions', () => {
    const login = (sid: string) =>
      container.resolve(SessionService).createOrUpdate(USER_A, `refresh-${sid}`, { sid, refreshTokenId: sid })

    it('[AC5] removes devices when a new login replaces the session', async () => {
      await registerDevice(USER_A, 'previous')

      await login('next')

      expect(await fidsOf(USER_A)).toEqual([])
    })

    it('[AC5] removes devices when the session is revoked', async () => {
      await login('current')
      await registerDevice(USER_A, 'device')

      await container.resolve(SessionService).revokeByUserIdAndSid(USER_A, 'current', 'logout')

      expect(await fidsOf(USER_A)).toEqual([])
    })

    it('[AC5] keeps devices when a stale session logs out', async () => {
      await login('current')
      await registerDevice(USER_A, 'device')

      await container.resolve(SessionService).revokeByUserIdAndSid(USER_A, 'stale', 'logout')

      expect(await fidsOf(USER_A)).toEqual(['device'])
    })
  })
})
