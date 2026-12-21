import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { BILLING_TOKENS } from '~/modules/billing/billing.constants'
import { CREDIT_PACKAGE_STATUS } from '~/modules/billing/package/credit-package.constants'
import { PAYMENT_STATUS, PROVIDER_PAYMENT_STATUS } from '~/modules/billing/payment/payment.constants'
import { Payment } from '~/modules/billing/payment/payment.model'
import { createAccount, createPackage, createPayment, OTHER_ID, USER_ID } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { PAID, provider, fakeProvider, socket, auth, remote } from './payment.fixtures'

describe('payment', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(BILLING_TOKENS.IPaymentProvider, fakeProvider)
    container.registerInstance(SocketService, socket as never)
    await startMongo()
    app = createApp()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    provider.linkParams = []
    provider.remote = PAID
    provider.remoteError = undefined
    provider.verifyError = undefined
    provider.webhookOrderCode = 0
    socket.emit.mockClear()
  })

  describe('POST /payment', () => {
    const createBody = (packageId: unknown) => ({ packageId: String(packageId), method: 'bank_transfer' })

    it('[AC5] creates a payment with the price of the package, a link and a 15 minute expiry sent to PayOS', async () => {
      await createAccount(0, USER_ID)
      const pkg = await createPackage({ amount: 50000, points: 100 })

      const res = await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

      expect(res.status).toBe(201)
      expect(res.body.data).toMatchObject({
        amount: 50000,
        points: 100,
        status: PAYMENT_STATUS.PENDING,
        method: 'bank_transfer',
        qrCode: 'qr-data',
        accountName: 'ACCOUNT',
        accountNumber: '123456',
        bin: '970422'
      })
      expect(res.body.data.id).toBeTruthy()
      expect(typeof res.body.data.orderCode).toBe('number')
      const minutes = (new Date(res.body.data.expiresAt).getTime() - Date.now()) / 60_000
      expect(minutes).toBeGreaterThan(14)
      expect(minutes).toBeLessThan(16)
      expect(provider.linkParams).toHaveLength(1)
      expect(provider.linkParams[0].expiredAt * 1000).toBe(new Date(res.body.data.expiresAt).getTime())
      expect(await Payment.countDocuments({})).toBe(1)
    })

    it('[AC5] gives every payment its own order code', async () => {
      await createAccount(0, USER_ID)
      const first = await createPackage({ amount: 50000 })
      const second = await createPackage({ amount: 60000 })

      const a = await request(app).post('/api/v1/payment').set(auth()).send(createBody(first._id))
      const b = await request(app).post('/api/v1/payment').set(auth()).send(createBody(second._id))

      expect(a.body.data.orderCode).not.toBe(b.body.data.orderCode)
    })

    it('[AC5] keeps the amount and the points of the package at the time of the payment', async () => {
      await createAccount(0, USER_ID)
      const pkg = await createPackage({ amount: 50000, points: 100 })
      await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

      await pkg.updateOne({ amount: 99000, points: 1 })

      const stored = await Payment.findOne({})
      expect(stored?.amount).toBe(50000)
      expect(stored?.points).toBe(100)
    })

    it('[AC5] answers 200 with the open payment of the same package and method and creates no second link', async () => {
      await createAccount(0, USER_ID)
      const pkg = await createPackage()

      const first = await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))
      const second = await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

      expect([first.status, second.status]).toEqual([201, 200])
      expect(second.body.data.id).toBe(first.body.data.id)
      expect(provider.linkParams).toHaveLength(1)
      expect(await Payment.countDocuments({})).toBe(1)
    })

    it('[AC5] answers 404 for an unknown package, 400 for an inactive one, 422 for a bad body, 401 without a token', async () => {
      await createAccount(0, USER_ID)
      const inactive = await createPackage({ status: CREDIT_PACKAGE_STATUS.INACTIVE })

      const unknown = await request(app)
        .post('/api/v1/payment')
        .set(auth())
        .send(createBody('64b0000000000000000000ff'))
      const closed = await request(app).post('/api/v1/payment').set(auth()).send(createBody(inactive._id))
      const badId = await request(app).post('/api/v1/payment').set(auth()).send(createBody('x'))
      const badMethod = await request(app)
        .post('/api/v1/payment')
        .set(auth())
        .send({ packageId: String(inactive._id), method: 'cash' })
      const anonymous = await request(app).post('/api/v1/payment').send(createBody(inactive._id))

      expect([unknown.status, closed.status, badId.status, badMethod.status, anonymous.status]).toEqual([
        404, 400, 422, 422, 401
      ])
    })

    it.each([CREDIT_PACKAGE_STATUS.DRAFT, CREDIT_PACKAGE_STATUS.INACTIVE])(
      '[AC11] refuses a %s package with 400 before it reuses an open payment, and creates no link',
      async (status) => {
        await createAccount(0, USER_ID)
        const pkg = await createPackage()
        await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))
        await pkg.updateOne({ status })

        const res = await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

        expect(res.status).toBe(400)
        expect(provider.linkParams).toHaveLength(1)
        expect(await Payment.countDocuments({})).toBe(1)
      }
    )

    it('[AC5] carries the error code of the case: RES_001 for a missing package, BUS_001 for an inactive one', async () => {
      await createAccount(0, USER_ID)
      const inactive = await createPackage({ status: CREDIT_PACKAGE_STATUS.INACTIVE })

      const unknown = await request(app)
        .post('/api/v1/payment')
        .set(auth())
        .send(createBody('64b0000000000000000000ff'))
      const closed = await request(app).post('/api/v1/payment').set(auth()).send(createBody(inactive._id))

      expect([unknown.body.errorCode, closed.body.errorCode]).toEqual([
        ERROR_CODES.NOT_FOUND.code,
        ERROR_CODES.BUSINESS_RULE_VIOLATION.code
      ])
    })

    it('[AC5, AC13] three parallel requests end with one payment and every answer returns it', async () => {
      await createAccount(0, USER_ID)
      const pkg = await createPackage()
      const call = () => request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

      const answers = await Promise.all([call(), call(), call()])

      expect(await Payment.countDocuments({})).toBe(1)
      expect(new Set(answers.map((answer) => answer.body.data.id)).size).toBe(1)
      expect(answers.every((answer) => [200, 201].includes(answer.status))).toBe(true)
    })

    it('[AC5] settles an old pending payment before it is replaced: a payment PayOS reports paid is credited', async () => {
      const account = await createAccount(0, USER_ID)
      const pkg = await createPackage({ amount: 50000, points: 100 })
      const old = await createPayment(USER_ID, 1700000000020, {
        packageId: pkg._id,
        expiresAt: new Date(Date.now() + 60_000)
      })
      provider.remote = PAID

      const res = await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

      expect(res.status).toBe(201)
      expect((await Payment.findById(old._id))?.status).toBe(PAYMENT_STATUS.SUCCESS)
      expect((await Account.findById(account._id))?.balance).toBe(100)
    })

    it('[AC5] closes an old pending payment that PayOS still reports pending, then creates a new one', async () => {
      await createAccount(0, USER_ID)
      const pkg = await createPackage()
      const old = await createPayment(USER_ID, 1700000000021, {
        packageId: pkg._id,
        expiresAt: new Date(Date.now() + 60_000)
      })
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)

      const res = await request(app).post('/api/v1/payment').set(auth()).send(createBody(pkg._id))

      expect(res.status).toBe(201)
      expect((await Payment.findById(old._id))?.status).toBe(PAYMENT_STATUS.EXPIRED)
      expect(await Payment.countDocuments({ status: PAYMENT_STATUS.PENDING })).toBe(1)
    })
  })

  describe('GET /payment/:id', () => {
    it('[AC6] returns the mapped payment of the owner', async () => {
      const payment = await createPayment(USER_ID, 1700000000001)

      const res = await request(app).get(`/api/v1/payment/${payment._id}`).set(auth())

      expect(res.status).toBe(200)
      expect(res.body.data.id).toBe(String(payment._id))
      expect(res.body.data._id).toBeUndefined()
      expect(res.body.data.userId).toBeUndefined()
      expect(res.body.data.expiresAt).toBeTruthy()
    })

    it('[AC6] answers 404 for the payment of another user and for a missing one', async () => {
      const payment = await createPayment(OTHER_ID, 1700000000002)

      const foreign = await request(app).get(`/api/v1/payment/${payment._id}`).set(auth())
      const missing = await request(app).get('/api/v1/payment/64b0000000000000000000ff').set(auth())

      expect([foreign.status, missing.status]).toEqual([404, 404])
      expect(foreign.body.errorCode).toBe(ERROR_CODES.NOT_FOUND.code)
    })

    it('[AC6] never writes: a pending payment past its expiry stays pending when it is read', async () => {
      const payment = await createPayment(USER_ID, 1700000000003, { expiresAt: new Date(Date.now() - 1000) })

      const res = await request(app).get(`/api/v1/payment/${payment._id}`).set(auth())

      expect(res.body.data.status).toBe(PAYMENT_STATUS.PENDING)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })
  })
})
