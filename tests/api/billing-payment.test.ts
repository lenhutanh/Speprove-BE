import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { logger } from '~/core/logging/logger'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { IPaymentProvider } from '~/modules/billing/payment/adapters/payment.provider.interface'
import { BILLING_TOKENS } from '~/modules/billing/billing.constants'
import {
  PAYMENT_EVENT,
  PAYMENT_STATUS,
  PROVIDER_PAYMENT_STATUS,
  SETTLE_RESULT,
  SETTLE_SOURCE
} from '~/modules/billing/payment/payment.constants'
import { Payment } from '~/modules/billing/payment/payment.model'
import { PaymentService } from '~/modules/billing/payment/payment.service'
import { CreatePaymentLinkParams, ProviderPayment } from '~/modules/billing/payment/payment.type'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createAccount, createPackage, createPayment, OTHER_ID, USER_ID } from '../helpers/billing'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'
import { accessTokenForUser } from '../helpers/tokens'

const PAID: ProviderPayment = { status: PROVIDER_PAYMENT_STATUS.PAID, amount: 50000, amountPaid: 50000, references: [] }

const provider = {
  linkParams: [] as CreatePaymentLinkParams[],
  remote: PAID,
  remoteError: undefined as unknown,
  verifyError: undefined as unknown,
  webhookOrderCode: 0
}

const fakeProvider: IPaymentProvider = {
  createPaymentLink: async (params) => {
    provider.linkParams.push(params)
    return {
      externalId: `link-${provider.linkParams.length}`,
      qrCode: 'qr-data',
      accountName: 'ACCOUNT',
      accountNumber: '123456',
      bin: '970422',
      description: 'desc'
    }
  },
  verifyWebhook: async () => {
    if (provider.verifyError) throw provider.verifyError
    return { orderCode: provider.webhookOrderCode }
  },
  getPayment: async (orderCode) => {
    if (provider.remoteError) throw provider.remoteError
    return { ...provider.remote, references: [`bank-${orderCode}`] }
  }
}

const socket = { emit: vi.fn() }

const UNKNOWN_ACCOUNT_ID = '64b0000000000000000000aa'
const WEBHOOK_URL = '/api/v1/payment/webhook/payos'
const auth = (userId = USER_ID) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })
const remote = (status: ProviderPayment['status'], amountPaid = 50000): ProviderPayment => ({
  status,
  amount: 50000,
  amountPaid,
  references: []
})

describe('billing payment', () => {
  let app: ReturnType<typeof createApp>
  let payments: PaymentService

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(BILLING_TOKENS.IPaymentProvider, fakeProvider)
    container.registerInstance(SocketService, socket as never)
    await startMongo()
    app = createApp()
    payments = container.resolve(PaymentService)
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
      const inactive = await createPackage({ isActive: false })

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

    it('[AC5] carries the error code of the case: RES_001 for a missing package, BUS_001 for an inactive one', async () => {
      await createAccount(0, USER_ID)
      const inactive = await createPackage({ isActive: false })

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

  describe('POST /payment/webhook/payos', () => {
    const webhook = () => request(app).post(WEBHOOK_URL).send({})

    it('[AC1, AC2] credits the points, marks the payment paid with its bank reference and writes one ledger row', async () => {
      const account = await createAccount(5)
      const payment = await createPayment(account._id, 1700000000010, { points: 100, amount: 50000 })
      provider.webhookOrderCode = 1700000000010

      const res = await webhook()

      expect(res.status).toBe(200)
      expect((await Account.findById(account._id))?.balance).toBe(105)
      const stored = await Payment.findById(payment._id)
      expect(stored?.status).toBe(PAYMENT_STATUS.SUCCESS)
      expect(stored?.paidAt).toBeTruthy()
      expect(stored?.bankReferences).toEqual(['bank-1700000000010'])
      const rows = await CreditLog.find({ userId: account._id }).lean()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        type: 'plus',
        amount: 100,
        description: 'Nạp 100 điểm',
        descriptionKey: 'credit_log.payment_success',
        refType: 'payment',
        balanceBefore: 5,
        balanceAfter: 105
      })
      expect(String(rows[0].refId)).toBe(String(payment._id))
      expect(rows[0].descriptionMetadata).toMatchObject({ points: 100, amount: 50000, method: 'bank_transfer' })
    })

    it('[AC2] credits once when the same webhook arrives again', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000011)
      provider.webhookOrderCode = 1700000000011

      await Promise.all([webhook(), webhook()])
      await webhook()

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC2] credits nothing while PayOS reports less money than the order', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000012)
      provider.webhookOrderCode = 1700000000012
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PAID, 1)

      const res = await webhook()

      expect(res.status).toBe(200)
      expect((await Account.findById(account._id))?.balance).toBe(0)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })

    it('[AC1] answers 200 for an unknown order', async () => {
      provider.webhookOrderCode = 1700000000099
      expect((await webhook()).status).toBe(200)
    })

    it('[AC1] answers 400 for a bad signature', async () => {
      provider.verifyError = new AppError(ERROR_CODES.BAD_REQUEST, 'Invalid webhook payload')
      expect((await webhook()).status).toBe(400)
    })

    it('[AC1] answers 500 when settle fails with an unexpected error and leaves the payment pending', async () => {
      const payment = await createPayment(USER_ID, 1700000000013)
      provider.webhookOrderCode = 1700000000013
      provider.remoteError = new Error('unexpected')

      const res = await webhook()

      expect(res.status).toBe(500)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })

    it('[AC1] leaves the payment pending and writes nothing when the credit fails', async () => {
      const payment = await createPayment(UNKNOWN_ACCOUNT_ID, 1700000000019)
      provider.webhookOrderCode = 1700000000019

      const res = await webhook()

      expect(res.status).toBe(404)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
      expect(await CreditLog.countDocuments({})).toBe(0)
    })

    it('[AC1] answers the status of the provider when PayOS cannot be asked and changes nothing', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000015)
      provider.webhookOrderCode = 1700000000015
      provider.remoteError = new AppError(ERROR_CODES.SERVICE_TIMEOUT, 'PayOS did not answer in time')

      const res = await webhook()

      expect(res.status).toBe(504)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
      expect((await Account.findById(account._id))?.balance).toBe(0)
    })

    it('[AC3] credits a payment that was closed as expired or canceled before the money arrived', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000014, { status: PAYMENT_STATUS.EXPIRED })
      await createPayment(account._id, 1700000000016, { status: PAYMENT_STATUS.CANCELED })
      provider.webhookOrderCode = 1700000000014
      await webhook()
      provider.webhookOrderCode = 1700000000016
      await webhook()

      expect((await Account.findById(account._id))?.balance).toBe(200)
      expect(await Payment.countDocuments({ status: PAYMENT_STATUS.SUCCESS })).toBe(2)
    })

    it('[AC2] closes a pending payment as canceled or expired when PayOS says so, and never credits it', async () => {
      const account = await createAccount(0)
      const canceled = await createPayment(account._id, 1700000000017)
      const expired = await createPayment(account._id, 1700000000018)

      provider.remote = remote(PROVIDER_PAYMENT_STATUS.CANCELED, 0)
      provider.webhookOrderCode = 1700000000017
      await webhook()
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.EXPIRED, 0)
      provider.webhookOrderCode = 1700000000018
      await webhook()

      expect((await Payment.findById(canceled._id))?.status).toBe(PAYMENT_STATUS.CANCELED)
      expect((await Payment.findById(expired._id))?.status).toBe(PAYMENT_STATUS.EXPIRED)
      expect((await Account.findById(account._id))?.balance).toBe(0)
    })
  })

  describe('settle', () => {
    it('[AC2] 20 parallel settles of one payment credit once', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000030)

      const results = await Promise.all(
        Array.from({ length: 20 }, () => payments.settle(1700000000030, SETTLE_SOURCE.WEBHOOK))
      )

      expect(results.filter((result) => result === SETTLE_RESULT.SETTLED)).toHaveLength(1)
      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC2, AC3] a webhook and the job at the same time credit once', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000031)

      await Promise.all([
        payments.settle(1700000000031, SETTLE_SOURCE.WEBHOOK),
        payments.settle(1700000000031, SETTLE_SOURCE.JOB)
      ])

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC2] rolls back the status when the credit fails, so the next settle can credit', async () => {
      const payment = await createPayment(UNKNOWN_ACCOUNT_ID, 1700000000032)

      await expect(payments.settle(1700000000032, SETTLE_SOURCE.JOB)).rejects.toBeTruthy()

      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })

    it('[AC13] refuses a second payment that carries the same bank reference', async () => {
      await createPayment(USER_ID, 1700000000033, { bankReferences: ['same'] })

      await expect(createPayment(OTHER_ID, 1700000000034, { bankReferences: ['same'] })).rejects.toMatchObject({
        code: 11000
      })
    })

    it('[AC13] refuses a second pending payment of the same user, package and method', async () => {
      const pkg = await createPackage()
      await createPayment(USER_ID, 1700000000035, { packageId: pkg._id })

      await expect(createPayment(USER_ID, 1700000000036, { packageId: pkg._id })).rejects.toMatchObject({ code: 11000 })
    })
  })

  describe('socket', () => {
    it('[AC15] tells the user once, after the commit, when a payment is credited', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000040)

      await Promise.all([
        payments.settle(1700000000040, SETTLE_SOURCE.WEBHOOK),
        payments.settle(1700000000040, SETTLE_SOURCE.JOB)
      ])

      expect(socket.emit).toHaveBeenCalledTimes(2)
      expect(socket.emit).toHaveBeenCalledWith(String(account._id), PAYMENT_EVENT.UPDATED, {
        paymentId: String(payment._id),
        status: PAYMENT_STATUS.SUCCESS
      })
      expect(socket.emit).toHaveBeenCalledWith(
        String(account._id),
        'notification:new',
        expect.objectContaining({ refId: String(payment._id) })
      )
    })

    it('[AC15] tells nothing when the credit fails and when PayOS reports no change', async () => {
      await createPayment(UNKNOWN_ACCOUNT_ID, 1700000000041)
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000042)
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)

      await payments.settle(1700000000041, SETTLE_SOURCE.JOB).catch(() => undefined)
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)
      await payments.settle(1700000000042, SETTLE_SOURCE.JOB)

      expect(socket.emit).not.toHaveBeenCalled()
    })
  })

  describe('logs', () => {
    it('[AC4] writes the line of a settled payment with its fields and no personal data', async () => {
      const info = vi.spyOn(logger, 'info')
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000050)

      await payments.settle(1700000000050, SETTLE_SOURCE.JOB)

      expect(info).toHaveBeenCalledWith('[Payment] status changed', {
        orderCode: 1700000000050,
        paymentId: String(payment._id),
        from: PAYMENT_STATUS.PENDING,
        to: PAYMENT_STATUS.SUCCESS,
        source: SETTLE_SOURCE.JOB
      })
    })

    it('[AC4] warns when PayOS reports less money than the order', async () => {
      const warn = vi.spyOn(logger, 'warn')
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000051)
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PAID, 10)

      await payments.settle(1700000000051, SETTLE_SOURCE.JOB)

      expect(warn).toHaveBeenCalledWith('[Payment] amount not covered', {
        orderCode: 1700000000051,
        amount: 50000,
        amountPaid: 10
      })
    })

    it('[AC4] logs the received webhook and the failure of a settle with the order code and the cause', async () => {
      const info = vi.spyOn(logger, 'info')
      const error = vi.spyOn(logger, 'error')
      await createPayment(USER_ID, 1700000000052)
      provider.webhookOrderCode = 1700000000052
      provider.remoteError = new Error('PayOS is down')

      await request(app).post(WEBHOOK_URL).send({})

      expect(info).toHaveBeenCalledWith('[Payment] webhook received', { orderCode: 1700000000052 })
      expect(error).toHaveBeenCalledWith('[Payment] settle failed', {
        orderCode: 1700000000052,
        cause: 'PayOS is down'
      })
    })
  })
})
