import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { Payment } from '~/modules/billing/payment/payment.model'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'
import { paymentDocument } from '../billing/billing.fixtures'

const NOW = new Date('2026-12-23T12:00:00+07:00')
const ROUTES = [
  ['/api/v1/payment/stats', 'PAYMENT:LIST'],
  ['/api/v1/account/stats', 'ACCOUNT:LIST'],
  ['/api/v1/attempt/stats', 'ATTEMPT:LIST']
] as const

const vn = (value: string) => new Date(`${value}+07:00`)
const id = (n: number) => new mongoose.Types.ObjectId(n.toString(16).padStart(24, '0'))

const attempt = (user: number, at: string, overrides: Record<string, unknown> = {}) => ({
  userId: id(user),
  mockTestId: null,
  part: 1,
  status: 'DONE',
  createdAt: vn(at),
  updatedAt: vn(at),
  ...overrides
})
const payment = (orderCode: number, overrides: Record<string, unknown>) => paymentDocument(id(1), orderCode, overrides)
const account = (n: number, at: string, overrides: Record<string, unknown> = {}) => ({
  email: `user${n}@example.com`,
  fullName: `User ${n}`,
  deletedAt: null,
  createdAt: vn(at),
  ...overrides
})

describe('dashboard stats', () => {
  let app: ReturnType<typeof createApp>

  const read = async (path: string, days?: number) => {
    const permission = ROUTES.find(([route]) => route === path)![1]
    const res = await request(app)
      .get(path)
      .query(days ? { days } : {})
      .set('Authorization', `Bearer ${accessTokenFor([permission])}`)
    expect(res.status).toBe(200)
    return res.body.data
  }

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  describe.each(ROUTES)('%s', (path, permission) => {
    const get = (query: Record<string, unknown>, token?: string) => {
      const call = request(app).get(path).query(query)
      return token ? call.set('Authorization', `Bearer ${token}`) : call
    }

    it('needs a token and its permission', async () => {
      expect((await get({})).status).toBe(401)
      expect((await get({}, accessTokenFor(['TOPIC:LIST']))).status).toBe(403)
      expect((await get({}, accessTokenFor([permission]))).status).toBe(200)
    })

    it.each(['0', '8', '365', 'week'])('refuses %s days', async (days) => {
      expect((await get({ days }, accessTokenFor([permission]))).status).toBe(422)
    })
  })

  it('sums the revenue of successful payments by the day they were recorded in Vietnam', async () => {
    const paid = (orderCode: number, amount: number, at: string) =>
      payment(orderCode, { amount, status: 'success', paidAt: vn(at) })
    await Payment.collection.insertMany([
      paid(1, 50000, '2026-12-17T00:00:00'),
      paid(2, 20000, '2026-12-23T06:30:00'),
      paid(3, 10000, '2026-12-23T11:00:00'),
      paid(4, 100000, '2026-12-16T23:59:59'),
      paid(5, 200000, '2026-12-10T00:00:00'),
      paid(6, 999000, '2026-12-09T23:59:59'),
      payment(7, { status: 'canceled', userId: id(2) })
    ])

    const stats = await read('/api/v1/payment/stats', 7)

    expect(stats.revenue).toEqual({ current: 80000, previous: 300000 })
    expect(stats.days).toEqual([
      { date: '2026-12-17', amount: 50000 },
      { date: '2026-12-18', amount: 0 },
      { date: '2026-12-19', amount: 0 },
      { date: '2026-12-20', amount: 0 },
      { date: '2026-12-21', amount: 0 },
      { date: '2026-12-22', amount: 0 },
      { date: '2026-12-23', amount: 30000 }
    ])
  })

  it('counts a pending payment as overdue one hour after it expired', async () => {
    await Payment.collection.insertMany([
      payment(1, { status: 'pending', userId: id(1), expiresAt: vn('2026-12-23T10:59:59') }),
      payment(2, { status: 'pending', userId: id(2), expiresAt: vn('2026-12-23T11:00:01') }),
      payment(3, { status: 'expired', userId: id(3), expiresAt: vn('2026-12-20T00:00:00') })
    ])

    expect((await read('/api/v1/payment/stats')).overdue).toBe(1)
  })

  it('counts the accounts of each period, without the deleted ones', async () => {
    await Account.collection.insertMany([
      account(1, '2026-12-17T00:00:00'),
      account(2, '2026-12-23T08:00:00'),
      account(3, '2026-12-16T23:59:59'),
      account(4, '2026-12-09T23:59:59'),
      account(5, '2026-12-20T00:00:00', { deletedAt: NOW })
    ])

    expect(await read('/api/v1/account/stats', 7)).toEqual({ created: { current: 2, previous: 1 } })
  })

  it('counts a learner once and tells who came back', async () => {
    await Attempt.collection.insertMany([
      attempt(1, '2026-12-20T08:00:00'),
      attempt(1, '2026-12-21T08:00:00', { mockTestId: id(900), order: 1 }),
      attempt(1, '2026-12-12T08:00:00'),
      attempt(2, '2026-12-22T08:00:00'),
      attempt(3, '2026-12-11T08:00:00'),
      attempt(3, '2026-12-05T08:00:00'),
      attempt(4, '2026-12-10T00:00:00'),
      attempt(5, '2026-12-03T00:00:00'),
      attempt(6, '2026-12-02T23:59:59')
    ])

    const stats = await read('/api/v1/attempt/stats', 7)

    expect(stats.learners).toEqual({ current: 2, previous: 3 })
    expect(stats.returnRate.current).toBeCloseTo(1 / 3)
    expect(stats.returnRate.previous).toBeCloseTo(1 / 2)
  })

  it('splits the answers of a day into practice and mock test, and counts the failed ones', async () => {
    await Attempt.collection.insertMany([
      attempt(1, '2026-12-22T23:59:59'),
      attempt(1, '2026-12-23T00:00:00'),
      attempt(2, '2026-12-23T09:00:00', { status: 'FAILED' }),
      attempt(2, '2026-12-23T09:00:00', { mockTestId: id(900), order: 1 }),
      attempt(2, '2026-12-01T09:00:00', { status: 'FAILED' })
    ])

    const stats = await read('/api/v1/attempt/stats', 7)

    expect(stats.days).toHaveLength(7)
    expect(stats.days.slice(-2)).toEqual([
      { date: '2026-12-22', practice: 1, mock: 0 },
      { date: '2026-12-23', practice: 2, mock: 1 }
    ])
    expect(stats.failed).toBe(1)
  })

  it('answers zeros, and no return rate, without any data', async () => {
    const [payments, accounts, attempts] = await Promise.all(ROUTES.map(([path]) => read(path)))

    expect(payments).toMatchObject({ revenue: { current: 0, previous: 0 }, overdue: 0 })
    expect(payments.days).toHaveLength(30)
    expect(accounts).toEqual({ created: { current: 0, previous: 0 } })
    expect(attempts).toMatchObject({
      learners: { current: 0, previous: 0 },
      returnRate: { current: null, previous: null },
      failed: 0
    })
  })

  it('reads the database a fixed number of times, however much data there is', async () => {
    const fill = async (count: number) => {
      const numbers = Array.from({ length: count }, (_, index) => index)
      const at = (index: number) => `2026-12-${String(1 + (index % 22)).padStart(2, '0')}T08:00:00`
      await resetMongo()
      await Payment.collection.insertMany(
        numbers.map((n) => payment(n + 1, { status: 'success', userId: id(n), paidAt: vn(at(n)) }))
      )
      await Account.collection.insertMany(numbers.map((n) => account(n, at(n))))
      await Attempt.collection.insertMany(numbers.map((n) => attempt(n, at(n))))
    }
    const countReads = async (path: string, days: number) => {
      let reads = 0
      mongoose.set('debug', () => (reads += 1))
      try {
        await read(path, days)
      } finally {
        mongoose.set('debug', false)
      }
      return reads
    }
    const countAll = async () => {
      const counts: number[] = []
      for (const days of [7, 90]) for (const [path] of ROUTES) counts.push(await countReads(path, days))
      return counts
    }

    await fill(20)
    const few = await countAll()
    await fill(200)

    expect(few).toEqual([2, 1, 3, 2, 1, 3])
    expect(await countAll()).toEqual(few)
  })
})
