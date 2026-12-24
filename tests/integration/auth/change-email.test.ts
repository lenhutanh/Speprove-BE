import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ICacheService } from '~/core/cache/cache.service.interface'
import { TOKENS } from '~/core/di/di.constants'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IPasswordHasher } from '~/core/security/password-hasher.service.interface'
import { createApp } from '~/main/app'
import { ACCOUNT_STATUS } from '~/modules/account/account.constants'
import { Account } from '~/modules/account/account.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { AuthService } from '~/modules/auth/auth.service'
import { RECENT_SIGN_IN_MS } from '~/modules/auth/auth.constants'
import { Session } from '~/modules/auth/session/session.model'
import { NotificationProducer } from '~/modules/notification/jobs/notification.producer'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

const PASSWORD = 'Str0ng!Passw0rd'
const NEW_EMAIL = 'new@example.com'

let app: ReturnType<typeof createApp>
let sent: { to: string; otp: string }[]

/** Signs a learner in; without a password the account only has Google. */
const signIn = async (email: string, password?: string) => {
  const account = await Account.create({
    fullName: 'Learner',
    email,
    password: password ? await container.resolve<IPasswordHasher>(TOKENS.IPasswordHasher).hash(password) : null,
    groupId: (await Group.findOne({ name: GROUP_NAME.USER }))!._id,
    status: ACCOUNT_STATUS.ACTIVE
  })
  const tokens = await container.resolve(AuthService).issueAuthTokens(account, {})
  const cookies = [`accessToken=${tokens.accessToken}`, `refreshToken=${tokens.refreshToken}`]
  const post = (path: string, body: object = {}) =>
    request(app).post(`/api/v1/auth/${path}`).set('Cookie', cookies).send(body)
  return { id: account.id as string, cookies, post }
}

const emailOf = async (id: string) => (await Account.findById(id).lean())?.email

describe('[learner-redesign AC24] change of email', () => {
  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(NotificationProducer, {
      sendOtp: async ({ to, htmlContent }: { to: string; htmlContent: string }) => {
        sent.push({ to, otp: htmlContent.match(/\b\d{6}\b/)![0] })
      }
    } as never)
    app = createApp()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    sent = []
    await container.resolve<ICacheService>(TOKENS.ICacheService).clearPrefix('')
    await resetMongo()
    await Group.create({ name: GROUP_NAME.USER, permissionIds: [] })
  })

  it('takes the password, then the code sent to the new address, and keeps the session', async () => {
    const learner = await signIn('old@example.com', PASSWORD)

    const asked = await learner.post('change-email', { email: ' New@Example.com ', currentPassword: PASSWORD })
    expect([asked.status, asked.body.data]).toEqual([200, { cooldownSeconds: 60 }])
    expect(sent.map(({ to }) => to)).toEqual([NEW_EMAIL])
    expect(await emailOf(learner.id)).toBe('old@example.com')

    expect((await learner.post('verify-change-email', { otp: sent[0].otp })).status).toBe(200)
    expect(await emailOf(learner.id)).toBe(NEW_EMAIL)
    expect((await learner.post('refresh')).status).toBe(200)

    const signInWith = (email: string) => request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD })
    expect((await signInWith('old@example.com')).status).toBe(401)
    expect((await signInWith(NEW_EMAIL)).status).toBe(200)
  })

  it('refuses a wrong or missing password and sends nothing', async () => {
    const learner = await signIn('old@example.com', PASSWORD)

    for (const currentPassword of ['Wr0ng!Passw0rd', undefined]) {
      const res = await learner.post('change-email', { email: NEW_EMAIL, currentPassword })
      expect([res.status, res.body.errorCode]).toEqual([400, ERROR_CODES.BAD_REQUEST.code])
    }
    expect(sent).toEqual([])
  })

  it('refuses an address that has an account, also when it was taken while the code was on its way', async () => {
    const learner = await signIn('old@example.com', PASSWORD)
    const ask = () => learner.post('change-email', { email: NEW_EMAIL, currentPassword: PASSWORD })
    await ask()
    await signIn(NEW_EMAIL)

    const late = await learner.post('verify-change-email', { otp: sent[0].otp })
    expect([late.status, late.body.errorCode]).toEqual([409, ERROR_CODES.DUPLICATE_ENTRY.code])
    expect((await ask()).body.errorCode).toBe(ERROR_CODES.DUPLICATE_ENTRY.code)
    expect(await emailOf(learner.id)).toBe('old@example.com')
  })

  it('takes a code only from the person who asked for it', async () => {
    const learner = await signIn('old@example.com', PASSWORD)
    const other = await signIn('other@example.com', PASSWORD)
    await learner.post('change-email', { email: NEW_EMAIL, currentPassword: PASSWORD })

    const stolen = await other.post('verify-change-email', { otp: sent[0].otp })
    expect(stolen.body.errorCode).toBe(ERROR_CODES.OTP_INVALID.code)
    const wrong = await learner.post('verify-change-email', { otp: sent[0].otp === '000000' ? '111111' : '000000' })
    expect(wrong.body.errorCode).toBe(ERROR_CODES.OTP_INVALID.code)
    expect(await emailOf(learner.id)).toBe('old@example.com')
  })

  it('asks an account without a password to sign in again after a while, also before it sets one', async () => {
    const learner = await signIn('google@example.com')
    expect((await learner.post('change-email', { email: NEW_EMAIL })).status).toBe(200)

    await Session.updateOne({ userId: learner.id }, { signedInAt: new Date(Date.now() - RECENT_SIGN_IN_MS - 1000) })
    const late = await learner.post('change-email', { email: 'third@example.com' })
    expect([late.status, late.body.errorCode]).toEqual([403, ERROR_CODES.RECENT_SIGN_IN_REQUIRED.code])
    const setPassword = await request(app)
      .put('/api/v1/auth/set-password')
      .set('Cookie', learner.cookies)
      .send({ password: PASSWORD, confirmPassword: PASSWORD })
    expect(setPassword.body.errorCode).toBe(ERROR_CODES.RECENT_SIGN_IN_REQUIRED.code)
  })

  it('does not count a refresh as a sign-in, and tells a deleted account so', async () => {
    const learner = await signIn('google@example.com')
    const signedInAt = new Date(Date.now() - RECENT_SIGN_IN_MS - 1000)
    await Session.updateOne({ userId: learner.id }, { signedInAt })
    await learner.post('refresh')
    expect((await Session.findOne({ userId: learner.id }).lean())?.signedInAt).toEqual(signedInAt)

    await Account.updateOne({ _id: learner.id }, { deletedAt: new Date() })
    expect((await learner.post('refresh')).body.errorCode).toBe(ERROR_CODES.ACCOUNT_LOCKED.code)
  })
})
