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
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { Voice } from '~/modules/content/voice/voice.model'
import { VOICE_GENDER, VOICE_STATUS } from '~/modules/content/voice/voice.constants'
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
      gender: VOICE_GENDER.FEMALE,
      locale: 'en-US',
      status: VOICE_STATUS.ACTIVE,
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

  describe('[learning-path AC1, AC42] a right OTP', () => {
    const verify = async (headers: Record<string, string> = {}) => {
      const body = { email: 'new@example.com', fullName: 'New User', password: PASSWORD, confirmPassword: PASSWORD }
      await request(app).post('/api/v1/auth/register').send(body)
      return await request(app)
        .post('/api/v1/auth/verify-register')
        .set(headers)
        .send({ email: body.email, otp: capturedOtp })
    }

    it('creates the account with 100 credits and signs the browser in', async () => {
      const res = await verify()

      expect([res.status, res.body.data]).toEqual([200, undefined])
      const cookies = res.get('Set-Cookie') ?? []
      expect(cookies.map((cookie) => cookie.split('=')[0]).sort()).toEqual(['accessToken', 'refreshToken'])
      expect(cookies.every((cookie) => cookie.includes('HttpOnly'))).toBe(true)

      const me = await request(app).get('/api/v1/account/me').set('Cookie', cookies)
      expect([me.status, me.body.data.email, me.body.data.balance]).toEqual([200, 'new@example.com', 100])
      const rows = await CreditLog.find({ userId: me.body.data.id }).lean()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ amount: 100, balanceBefore: 0, balanceAfter: 100 })
      expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', cookies)).status).toBe(200)
    })

    it('gives the tokens to a mobile client in the body', async () => {
      const res = await verify({ 'x-client-type': 'mobile' })

      expect(res.body.data.accessToken).toBeTypeOf('string')
      expect(res.body.data.refreshToken).toBeTypeOf('string')
      expect(res.get('Set-Cookie')).toBeUndefined()
    })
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
