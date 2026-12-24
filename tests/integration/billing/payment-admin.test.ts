import mongoose from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { BILLING_TOKENS } from '~/modules/billing/billing.constants'
import {
  PAYMENT_EVENT,
  PAYMENT_STATUS,
  PROVIDER_PAYMENT_STATUS,
  SETTLE_RESULT
} from '~/modules/billing/payment/payment.constants'
import { Payment } from '~/modules/billing/payment/payment.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'
import { createAccount, createPayment, OTHER_ID } from './billing.fixtures'
import { fakeProvider, PAID, provider, remote, socket, UNKNOWN_ACCOUNT_ID, WEBHOOK_URL } from './payment.fixtures'

const ADMIN_ID = '64b0000000000000000000ad'
const { PENDING, SUCCESS, CANCELED, EXPIRED } = PAYMENT_STATUS

const auth = (...permissions: string[]) => ({
  Authorization: `Bearer ${accessTokenForUser(ADMIN_ID, permissions)}`
})

describe('admin payments', () => {
  let app: ReturnType<typeof createApp>
  const getPayment = vi.spyOn(fakeProvider, 'getPayment')

  const list = (query: Record<string, unknown> = {}) =>
    request(app).get('/api/v1/payment/all').query(query).set(auth('PAYMENT:LIST'))
  const summary = (query: Record<string, unknown> = {}) =>
    request(app).get('/api/v1/payment/summary').query(query).set(auth('PAYMENT:LIST'))
  const recheck = (id: unknown) =>
    request(app)
      .post(`/api/v1/payment/${String(id)}/recheck`)
      .set(auth('PAYMENT:UPDATE'))
  const ledger = (query: Record<string, unknown>) =>
    request(app).get('/api/v1/credit-log/all').query(query).set(auth('CREDIT_LOG:LIST'))
  const orderCodes = (res: request.Response) => res.body.data.map((row: { orderCode: number }) => row.orderCode)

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
    provider.remote = PAID
    provider.remoteError = undefined
    provider.verifyError = undefined
    provider.webhookOrderCode = 0
    socket.emit.mockClear()
    getPayment.mockClear()
  })

  describe('access', () => {
    it.each([
      ['get', '/api/v1/payment/all'],
      ['get', '/api/v1/payment/summary'],
      ['post', `/api/v1/payment/${OTHER_ID}/recheck`],
      ['get', `/api/v1/credit-log/all?userId=${OTHER_ID}`]
    ] as const)('[AC18] %s %s answers 401 without a token and 403 without the permission', async (method, url) => {
      expect((await request(app)[method](url)).status).toBe(401)
      expect((await request(app)[method](url).set(auth('ACCOUNT:LIST'))).status).toBe(403)
    })

    it('[AC5] GET /payment/:id still answers 404 to an admin who does not own the payment', async () => {
      const payment = await createPayment(OTHER_ID, 1700000000001)

      const res = await request(app).get(`/api/v1/payment/${payment._id}`).set(auth('PAYMENT:LIST', 'PAYMENT:UPDATE'))

      expect(res.status).toBe(404)
    })
  })

  describe('GET /payment/all', () => {
    it('[AC1] lists the payments of every learner, newest first, with the learner and no receiving account', async () => {
      const [first, second] = [await createAccount(), await createAccount()]
      await createPayment(first._id, 1, { createdAt: new Date('2026-12-01T00:00:00Z') })
      await createPayment(second._id, 2, {
        createdAt: new Date('2026-12-02T00:00:00Z'),
        status: SUCCESS,
        paidAt: new Date('2026-12-02T00:01:00Z'),
        bankReferences: ['FT1']
      })

      const res = await list()

      expect(res.status).toBe(200)
      expect(orderCodes(res)).toEqual([2, 1])
      expect(res.body.meta).toMatchObject({ page: 1, total: 2 })
      expect(res.body.data[0]).toEqual({
        id: expect.any(String),
        orderCode: 2,
        user: { id: String(second._id), email: second.email, fullName: second.fullName },
        amount: 50000,
        points: 100,
        method: 'bank_transfer',
        status: SUCCESS,
        description: 'desc',
        externalId: 'ext-2',
        bankReferences: ['FT1'],
        createdAt: '2026-12-02T00:00:00.000Z',
        expiresAt: expect.any(String),
        paidAt: '2026-12-02T00:01:00.000Z'
      })
      expect(res.body.data[1]).toMatchObject({ paidAt: null, bankReferences: [] })
    })

    it('[AC2] filters by status and by dates, both ends included', async () => {
      const account = await createAccount()
      const day = (value: string) => ({ packageId: new mongoose.Types.ObjectId(), createdAt: new Date(value) })
      await createPayment(account._id, 1, day('2026-12-01T00:00:00Z'))
      await createPayment(account._id, 2, { ...day('2026-12-02T00:00:00Z'), status: EXPIRED })
      await createPayment(account._id, 3, day('2026-12-03T00:00:00Z'))

      expect(orderCodes(await list({ status: EXPIRED }))).toEqual([2])
      expect(orderCodes(await list({ from: '2026-12-02T07:00:00+07:00' }))).toEqual([3, 2])
      expect(orderCodes(await list({ to: '2026-12-02T00:00:00Z' }))).toEqual([2, 1])
    })

    it('[AC2] answers 422 for a range in the wrong order, a date without an offset and an unknown status', async () => {
      expect((await list({ from: '2026-12-02T00:00:00Z', to: '2026-12-01T00:00:00Z' })).status).toBe(422)
      expect((await list({ from: '2026-12-02' })).status).toBe(422)
      expect((await list({ status: 'paid' })).status).toBe(422)
    })

    it('[AC3] finds by order code, by a pasted transfer note, and by part of the email or the name', async () => {
      const [an, binh] = [await createAccount(), await createAccount()]
      await Account.updateOne({ _id: an._id }, { email: 'an.nguyen@example.com', fullName: 'Nguyen An' })
      await Account.updateOne({ _id: binh._id }, { email: 'binh@example.com', fullName: 'Tran Binh' })
      await createPayment(an._id, 176600000000001)
      await createPayment(binh._id, 176600000000002)

      expect(orderCodes(await list({ search: '176600000000001' }))).toEqual([176600000000001])
      expect(orderCodes(await list({ search: 'CK den SP176600000000002 tu MB' }))).toEqual([176600000000002])
      expect(orderCodes(await list({ search: 'AN.NGUYEN@' }))).toEqual([176600000000001])
      expect(orderCodes(await list({ search: 'tran b' }))).toEqual([176600000000002])
      expect(orderCodes(await list({ search: '000002' }))).toEqual([176600000000002])
      expect(orderCodes(await list({ search: 'SP17660' })).sort()).toEqual([176600000000001, 176600000000002])
      expect((await summary({ search: '000002' })).body.data.total).toBe(1)
      expect(orderCodes(await list({ search: '99999' }))).toEqual([])
      expect(orderCodes(await list({ search: 'nobody' }))).toEqual([])
    })

    it('[AC3] does not read an order code out of an email', async () => {
      const [learner, other] = [await createAccount(), await createAccount()]
      await Account.updateOne({ _id: learner._id }, { email: 'sp4@example.com' })
      await createPayment(learner._id, 176600000000001)
      await createPayment(other._id, 176600000000004)

      expect(orderCodes(await list({ search: 'sp4@example.com' }))).toEqual([176600000000001])
      expect(orderCodes(await list({ search: 'SP4' }))).toHaveLength(2)
    })

    it('[AC3] answers 400 when 500 learners match the search', async () => {
      const groupId = new mongoose.Types.ObjectId()
      await Account.insertMany(
        Array.from({ length: 500 }, (_, index) => ({
          fullName: 'Same Name',
          email: `same${index}@example.com`,
          groupId
        }))
      )

      expect((await list({ search: 'same name' })).status).toBe(400)
      expect((await summary({ search: 'same name' })).status).toBe(400)
      expect((await list({ search: 'same499@' })).status).toBe(200)
    })

    it('[AC4] keeps the payment of a deleted account and answers no user when the account is unknown', async () => {
      const deleted = await createAccount()
      await Account.updateOne({ _id: deleted._id }, { deletedAt: new Date() })
      await createPayment(deleted._id, 1)
      await createPayment(UNKNOWN_ACCOUNT_ID, 2)

      const res = await list()

      const users = Object.fromEntries(
        res.body.data.map((row: { orderCode: number; user: unknown }) => [row.orderCode, row.user])
      )
      expect(users[1]).toMatchObject({ email: deleted.email })
      expect(users[2]).toBeNull()
      expect(orderCodes(await list({ search: deleted.email }))).toEqual([1])
    })
  })

  describe('GET /payment/summary', () => {
    it('[AC6] counts by status with the search and the dates of the list, whatever the status filter', async () => {
      const [first, second] = [await createAccount(), await createAccount()]
      const payment = (userId: mongoose.Types.ObjectId, orderCode: number, status: string, createdAt: string) =>
        createPayment(userId, orderCode, { status, createdAt: new Date(createdAt) })
      await payment(first._id, 1, SUCCESS, '2026-12-01T00:00:00Z')
      await payment(first._id, 2, SUCCESS, '2026-12-03T00:00:00Z')
      await payment(first._id, 3, EXPIRED, '2026-12-03T00:00:00Z')
      await payment(second._id, 4, CANCELED, '2026-12-03T00:00:00Z')
      await payment(second._id, 5, PENDING, '2026-12-03T00:00:00Z')

      expect((await summary()).body.data).toEqual({ total: 5, pending: 1, success: 2, canceled: 1, expired: 1 })
      expect((await summary({ status: EXPIRED })).body.data.total).toBe(5)

      const query = { search: first.email, from: '2026-12-02T00:00:00Z' }
      expect((await summary(query)).body.data).toEqual({ total: 2, pending: 0, success: 1, canceled: 0, expired: 1 })
      expect((await list(query)).body.meta.total).toBe(2)
    })
  })

  describe('POST /payment/:id/recheck', () => {
    it.each([PENDING, CANCELED, EXPIRED])('[AC7, AC8] credits a %s payment that is paid in full', async (status) => {
      const account = await createAccount(5)
      const payment = await createPayment(account._id, 1700000000001, { status })

      const res = await recheck(payment._id)

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({
        result: SETTLE_RESULT.SETTLED,
        provider: { status: PROVIDER_PAYMENT_STATUS.PAID, amountPaid: 50000 },
        payment: { status: SUCCESS, bankReferences: ['bank-1700000000001'], user: { id: String(account._id) } }
      })
      expect((await Account.findById(account._id))?.balance).toBe(105)
      expect(socket.emit.mock.calls.map(([userId, event]) => [userId, event])).toEqual([
        [String(account._id), PAYMENT_EVENT.UPDATED],
        [String(account._id), 'notification:new']
      ])
    })

    it('[AC8] credits once when two checks and a webhook arrive together', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000002)
      provider.webhookOrderCode = 1700000000002

      await Promise.all([recheck(payment._id), recheck(payment._id), request(app).post(WEBHOOK_URL).send({})])

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC9] grants nothing for less than the price and says how much arrived', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000003, { status: EXPIRED })
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 20000)

      const { data } = (await recheck(payment._id)).body

      expect(data).toMatchObject({
        result: SETTLE_RESULT.UNCHANGED,
        provider: { amountPaid: 20000 },
        payment: { status: EXPIRED }
      })
      expect((await Account.findById(account._id))?.balance).toBe(0)
    })

    it('[AC7] closes a pending payment that was canceled and leaves one that is still open', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000004)

      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)
      expect((await recheck(payment._id)).body.data).toMatchObject({
        result: SETTLE_RESULT.UNCHANGED,
        payment: { status: PENDING }
      })

      provider.remote = remote(PROVIDER_PAYMENT_STATUS.CANCELED, 0)
      expect((await recheck(payment._id)).body.data).toMatchObject({
        result: SETTLE_RESULT.CLOSED,
        payment: { status: CANCELED }
      })
    })

    it('[AC10] does not ask the provider about a paid payment, and answers 404 and 422 for a wrong id', async () => {
      const payment = await createPayment((await createAccount())._id, 1700000000005, { status: SUCCESS })

      expect((await recheck(payment._id)).body.data).toMatchObject({ result: SETTLE_RESULT.UNCHANGED, provider: null })
      expect((await recheck(UNKNOWN_ACCOUNT_ID)).status).toBe(404)
      expect((await recheck('nope')).status).toBe(422)
      expect(getPayment).not.toHaveBeenCalled()
    })

    it.each([
      [502, ERROR_CODES.EXTERNAL_SERVICE_ERROR],
      [504, ERROR_CODES.SERVICE_TIMEOUT]
    ])('[AC10] answers %i when the provider cannot be asked and changes nothing', async (status, code) => {
      const payment = await createPayment((await createAccount())._id, 1700000000006)
      provider.remoteError = new AppError(code)

      expect((await recheck(payment._id)).status).toBe(status)
      expect((await Payment.findById(payment._id))?.status).toBe(PENDING)
    })
  })

  describe('GET /credit-log/all', () => {
    it('[AC21] lists one learner, with the order code of a top-up and who caused it', async () => {
      const [account, other] = [await createAccount(0), await createAccount(0)]
      const admin = await createAccount(0, ADMIN_ID)
      const byWebhook = await createPayment(account._id, 1700000000007)
      provider.webhookOrderCode = byWebhook.orderCode
      await request(app).post(WEBHOOK_URL).send({})
      const byAdmin = await createPayment(account._id, 1700000000008, { status: EXPIRED })
      await recheck(byAdmin._id)
      await recheck((await createPayment(other._id, 1700000000009))._id)

      const res = await ledger({ userId: String(account._id) })

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject([
        { orderCode: 1700000000008, actor: { id: ADMIN_ID, fullName: admin.fullName }, balanceAfter: 200 },
        { orderCode: 1700000000007, actor: null, balanceAfter: 100 }
      ])
      expect(res.body.data).toHaveLength(2)
    })

    it('[AC21] filters by kind, keeps the id of an actor that no longer exists, and needs a learner', async () => {
      const account = await createAccount(0)
      const row = { userId: account._id, type: 'minus', amount: 5, description: 'x', balanceBefore: 5, balanceAfter: 0 }
      await CreditLog.create({ ...row, refType: 'usage', createdBy: UNKNOWN_ACCOUNT_ID })
      await CreditLog.create({ ...row, refType: 'refund', type: 'plus' })

      const res = await ledger({ userId: String(account._id), refType: 'usage' })

      expect(res.body.data).toMatchObject([
        { refType: 'usage', orderCode: null, actor: { id: UNKNOWN_ACCOUNT_ID, fullName: null } }
      ])
      expect((await ledger({})).status).toBe(422)
    })

    it('[AC21] the list of the learner does not carry the actor or the order code', async () => {
      await CreditLog.create({
        userId: ADMIN_ID,
        type: 'plus',
        amount: 5,
        description: 'x',
        balanceBefore: 0,
        balanceAfter: 5
      })

      const [row] = (await request(app).get('/api/v1/credit-log').set(auth())).body.data

      expect(row).not.toHaveProperty('actor')
      expect(row).not.toHaveProperty('orderCode')
    })
  })
})
