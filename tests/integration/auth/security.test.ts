import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '~/main/app'
import { TOKENS } from '~/core/di/di.constants'
import { IPasswordHasher } from '~/core/security/password-hasher.service.interface'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { Group } from '~/modules/account/group/group.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { LOGIN_LOCKOUT, OTP_POLICY, OTP_TYPE, SOCKET_AUTH_EVENTS } from '~/modules/auth/auth.constants'
import { GoogleService } from '~/modules/auth/google.service'
import { SessionService } from '~/modules/auth/session/session.service'
import { SocketService } from '~/core/realtime/socket.service'
import { NotificationProducer } from '~/modules/notification/jobs/notification.producer'
import { Voice } from '~/modules/content/voice/voice.model'
import { GENDER_KIND } from '~/modules/content/voice/voice.constants'
import { STATUS } from '~/core/persistence/status.constants'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'

const PASSWORD = 'Str0ng!Passw0rd'

describe('Auth security, OTP lifecycle, Google mobile & session revocation', () => {
  let app: ReturnType<typeof createApp>
  let capturedOtp = ''

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(NotificationProducer, {
      sendOtp: async ({ htmlContent }: { htmlContent: string }) => {
        const match = htmlContent.match(/\b(\d{6})\b/)
        if (match) capturedOtp = match[1]
      }
    } as never)
    app = createApp()
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(async () => {
    capturedOtp = ''
    const cache = container.resolve<import('~/core/cache/cache.service.interface').ICacheService>(TOKENS.ICacheService)
    await cache.clearPrefix('')

    await resetMongo()
    await Voice.create({
      name: 'Default Voice',
      voiceCode: 'en-US-JennyNeural',
      gender: GENDER_KIND.FEMALE,
      locale: 'en-US',
      status: STATUS.ACTIVE,
      isDefault: true
    })
    const group = await Group.create({ name: GROUP_NAME.USER, permissionIds: [] })
    const password = await container.resolve<IPasswordHasher>(TOKENS.IPasswordHasher).hash(PASSWORD)
    await Account.create({
      fullName: 'Learner',
      email: 'learner@example.com',
      password,
      groupId: group._id,
      status: ACCOUNT_STATUS.ACTIVE
    })
  })

  it('locks login for an email after MAX_ATTEMPTS wrong passwords', async () => {
    for (let i = 0; i < LOGIN_LOCKOUT.MAX_ATTEMPTS; i++) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'learner@example.com', password: 'Wrong!Password1' })
      expect(res.status).toBe(401)
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'learner@example.com', password: PASSWORD })
    expect(lockedRes.status).toBe(429)
  })

  it('enforces OTP cooldown on register/resend-otp and invalidates OTP after MAX_ATTEMPTS', async () => {
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email: 'NewUser@example.com',
      fullName: 'New User',
      password: PASSWORD,
      confirmPassword: PASSWORD
    })
    expect(regRes.status).toBe(200)
    expect(regRes.body.data.cooldownSeconds).toBe(OTP_POLICY.COOLDOWN_SECONDS)
    expect(capturedOtp).toMatch(/^\d{6}$/)

    const earlyResend = await request(app).post('/api/v1/auth/resend-otp').send({
      email: 'newuser@example.com',
      type: OTP_TYPE.REGISTER
    })
    expect(earlyResend.status).toBe(429)

    for (let i = 0; i < OTP_POLICY.MAX_ATTEMPTS; i++) {
      const wrongOtp = await request(app)
        .post('/api/v1/auth/verify-register')
        .send({
          email: 'newuser@example.com',
          otp: '000000' === capturedOtp ? '111111' : '000000'
        })
      expect(wrongOtp.status).toBe(400)
    }

    const afterMax = await request(app).post('/api/v1/auth/verify-register').send({
      email: 'newuser@example.com',
      otp: capturedOtp
    })
    expect(afterMax.status).toBe(400)
  })

  it('authenticates mobile Google idToken via POST /api/v1/auth/google/mobile', async () => {
    const verifyMock = vi.spyOn(container.resolve(GoogleService), 'verifyIdToken').mockResolvedValueOnce({
      providerId: 'google-sub-123',
      email: 'mobile-user@example.com',
      fullName: 'Mobile User',
      emailVerified: true
    })

    const res = await request(app).post('/api/v1/auth/google/mobile').send({
      idToken: 'valid.google.id.token.string'
    })

    expect(res.status, JSON.stringify(res.body)).toBe(200)
    expect(res.body.data.accessToken).toBeTypeOf('string')
    expect(res.body.data.refreshToken).toBeTypeOf('string')
    verifyMock.mockRestore()
  })

  it('returns 400 from PUT /api/v1/auth/set-password if password already exists', async () => {
    const account = await Account.findOne({ email: 'learner@example.com' })
    const token = accessTokenForUser(account!.id)

    const res = await request(app)
      .put('/api/v1/auth/set-password')
      .set('Authorization', `Bearer ${token}`)
      .send({ password: PASSWORD, confirmPassword: PASSWORD })

    expect(res.status).toBe(400)
  })

  it('emits auth:session-revoked and disconnects sockets on SessionService.revokeAndDisconnect', async () => {
    const socketService = container.resolve(SocketService)
    const emitAndDisconnectSpy = vi.spyOn(socketService, 'emitAndDisconnect')
    const sessionService = container.resolve(SessionService)
    const account = await Account.findOne({ email: 'learner@example.com' })

    await sessionService.revokeAndDisconnect(account!.id, 'ACCOUNT_LOCKED')

    expect(emitAndDisconnectSpy).toHaveBeenCalledWith(account!.id, SOCKET_AUTH_EVENTS.SESSION_REVOKED, {
      reason: 'ACCOUNT_LOCKED'
    })
    emitAndDisconnectSpy.mockRestore()
  })
})
