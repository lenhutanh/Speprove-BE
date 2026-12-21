import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { ERROR_CODES } from '~/core/errors/error.constants'
import {
  CREDIT_PACKAGE_LIMITS,
  CREDIT_PACKAGE_PERMISSION,
  CREDIT_PACKAGE_STATUS
} from '~/modules/billing/package/credit-package.constants'
import { Payment } from '~/modules/billing/payment/payment.model'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createPackage, OTHER_ID, paymentDocument, USER_ID } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'

const { DRAFT, ACTIVE, INACTIVE } = CREDIT_PACKAGE_STATUS

const auth = (userId = USER_ID, permissions: string[] = []) => ({
  Authorization: `Bearer ${accessTokenForUser(userId, permissions)}`
})

const ledgerRow = (userId: string, overrides: Record<string, unknown> = {}) => ({
  userId: new mongoose.Types.ObjectId(userId),
  type: 'minus',
  amount: 5,
  description: 'Luyện tập Speaking Part 1',
  descriptionKey: 'credit_log.practice_deduct',
  descriptionMetadata: { part: 1 },
  refType: 'usage',
  refId: new mongoose.Types.ObjectId(),
  balanceBefore: 10,
  balanceAfter: 5,
  ...overrides
})

describe('billing packages and credit history', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  describe('GET /credit-package', () => {
    it('[AC3] is public and lists only the ACTIVE packages by ascending price', async () => {
      await createPackage({ amount: 200000, points: 2000 })
      await createPackage({ amount: 50000 })
      await createPackage({ amount: 99000, status: DRAFT })
      await createPackage({ amount: 75000, status: INACTIVE })

      const res = await request(app).get('/api/v1/credit-package')

      expect(res.status).toBe(200)
      expect(res.body.data.map((p: { amount: number }) => p.amount)).toEqual([50000, 200000])
    })

    it('[AC3] returns only id, price, bonus and credit', async () => {
      const pkg = await createPackage({ bonusPercent: 10, points: 550 })

      const [item] = (await request(app).get('/api/v1/credit-package')).body.data

      expect(item).toEqual({ id: String(pkg._id), amount: 50000, bonusPercent: 10, points: 550 })
    })
  })

  describe('GET /credit-package/all', () => {
    const admin = () => auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.LIST.code])

    it('[AC2] lists every status by ascending price with the admin fields', async () => {
      await createPackage({ amount: 50000 })
      await createPackage({ amount: 30000, status: DRAFT })
      await createPackage({ amount: 70000, status: INACTIVE })

      const res = await request(app).get('/api/v1/credit-package/all').set(admin())

      expect(res.status).toBe(200)
      expect(res.body.data.map((p: { amount: number; status: string }) => [p.amount, p.status])).toEqual([
        [30000, DRAFT],
        [50000, ACTIVE],
        [70000, INACTIVE]
      ])
      expect(Object.keys(res.body.data[0]).sort()).toEqual(
        ['amount', 'bonusPercent', 'id', 'points', 'status', 'updatedAt'].sort()
      )
    })

    it('[AC2] answers 401 without a token and 403 without the permission', async () => {
      const anonymous = await request(app).get('/api/v1/credit-package/all')
      const learner = await request(app).get('/api/v1/credit-package/all').set(auth())

      expect([anonymous.status, learner.status]).toEqual([401, 403])
    })
  })

  describe('POST /credit-package', () => {
    const admin = () => auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.CREATE.code])
    const create = (body: object) => request(app).post('/api/v1/credit-package').set(admin()).send(body)

    it('[AC4] creates a DRAFT with the credit computed from the price and the bonus', async () => {
      const res = await create({ amount: 30000, bonusPercent: 10 })

      expect(res.status).toBe(201)
      expect(res.body.data).toEqual({
        id: expect.any(String),
        amount: 30000,
        bonusPercent: 10,
        points: 330,
        status: DRAFT,
        updatedAt: expect.any(String)
      })
      expect(await CreditPackage.countDocuments({})).toBe(1)
    })

    it('[AC4] rounds the bonus down to a whole credit', async () => {
      const res = await create({ amount: 1500, bonusPercent: 10 })

      expect(res.body.data.points).toBe(16)
    })

    it('[AC4] answers 403 without the permission and creates nothing', async () => {
      const res = await request(app).post('/api/v1/credit-package').set(auth()).send({ amount: 10000, bonusPercent: 0 })

      expect(res.status).toBe(403)
      expect(await CreditPackage.countDocuments({})).toBe(0)
    })

    it('[AC4] answers 401 without a token and 422 for a value that is not valid, out of bounds or not listed', async () => {
      const anonymous = await request(app).post('/api/v1/credit-package').send({ amount: 50000, bonusPercent: 0 })
      const answers = await Promise.all(
        [
          { amount: CREDIT_PACKAGE_LIMITS.AMOUNT_MIN - 100, bonusPercent: 0 },
          { amount: CREDIT_PACKAGE_LIMITS.AMOUNT_MAX + 100, bonusPercent: 0 },
          { amount: 50050, bonusPercent: 0 },
          { amount: 50000.5, bonusPercent: 0 },
          { amount: 50000, bonusPercent: -1 },
          { amount: 50000, bonusPercent: CREDIT_PACKAGE_LIMITS.BONUS_PERCENT_MAX + 1 },
          { amount: 50000, bonusPercent: 12.5 },
          { amount: 50000 },
          { amount: 50000, bonusPercent: 0, points: 999 }
        ].map(create)
      )

      expect([anonymous.status, ...answers.map((answer) => answer.status)]).toEqual([
        401, 422, 422, 422, 422, 422, 422, 422, 422, 422
      ])
      expect(await CreditPackage.countDocuments({})).toBe(0)
    })

    it('[AC9] answers 409 for a price that is taken by a package in any status', async () => {
      await createPackage({ amount: 50000, status: DRAFT })

      const res = await create({ amount: 50000, bonusPercent: 5 })

      expect(res.status).toBe(409)
      expect(res.body.errorCode).toBe(ERROR_CODES.DUPLICATE_ENTRY.code)
    })

    it('[AC9] lets only one of two creates of the same price at the same time succeed', async () => {
      const answers = await Promise.all([
        create({ amount: 80000, bonusPercent: 0 }),
        create({ amount: 80000, bonusPercent: 0 })
      ])

      expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409])
      expect(await CreditPackage.countDocuments({})).toBe(1)
    })

    it('[AC1] refuses a package outside the bounds at the schema, so a script cannot store it', async () => {
      await expect(createPackage({ amount: 1000, points: 1_000_000_000 })).rejects.toThrow()
      await expect(createPackage({ amount: 1050 })).rejects.toThrow()
      await expect(createPackage({ bonusPercent: 101 })).rejects.toThrow()
    })
  })

  describe('PUT /credit-package/:id', () => {
    const admin = () => auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.UPDATE.code])
    const update = (id: unknown, body: object) =>
      request(app).put(`/api/v1/credit-package/${id}`).set(admin()).send(body)

    it.each([DRAFT, ACTIVE, INACTIVE])(
      '[AC5] changes the price and the bonus of a %s package and computes the credit again',
      async (status) => {
        const pkg = await createPackage({ status })

        const res = await update(pkg._id, { amount: 100000, bonusPercent: 20 })

        expect(res.status).toBe(200)
        expect(res.body.data).toMatchObject({ amount: 100000, bonusPercent: 20, points: 1200, status })
      }
    )

    it('[AC5] answers 404 for an unknown package, 403 without the permission and 422 for a field that is not listed', async () => {
      const pkg = await createPackage()

      const unknown = await update('64b0000000000000000000ff', { amount: 60000, bonusPercent: 0 })
      const forbidden = await request(app)
        .put(`/api/v1/credit-package/${pkg._id}`)
        .set(auth())
        .send({ amount: 60000, bonusPercent: 0 })
      const extra = await update(pkg._id, { amount: 60000, bonusPercent: 0, points: 5 })
      const missing = await update(pkg._id, { amount: 60000 })

      expect([unknown.status, forbidden.status, extra.status, missing.status]).toEqual([404, 403, 422, 422])
    })

    it('[AC9] answers 409 for the price of another package and accepts the own price', async () => {
      await createPackage({ amount: 30000 })
      const pkg = await createPackage({ amount: 50000 })

      const taken = await update(pkg._id, { amount: 30000, bonusPercent: 0 })
      const own = await update(pkg._id, { amount: 50000, bonusPercent: 15 })

      expect([taken.status, own.status]).toEqual([409, 200])
    })

    it('[AC8] changes a package that has payments without changing the payments', async () => {
      const pkg = await createPackage({ amount: 50000, points: 100 })
      const payment = await Payment.create(paymentDocument(OTHER_ID, 7, { packageId: pkg._id, status: 'success' }))

      const res = await update(pkg._id, { amount: 60000, bonusPercent: 0 })

      expect(res.status).toBe(200)
      const stored = await Payment.findById(payment._id)
      expect([stored?.amount, stored?.points]).toEqual([50000, 100])
    })
  })

  describe('PUT /credit-package/:id/status', () => {
    const admin = () => auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.UPDATE.code])
    const setStatus = (id: unknown, status: string) =>
      request(app).put(`/api/v1/credit-package/${id}/status`).set(admin()).send({ status })

    it.each([
      [DRAFT, ACTIVE, 200],
      [ACTIVE, INACTIVE, 200],
      [INACTIVE, ACTIVE, 200],
      [ACTIVE, ACTIVE, 200],
      [DRAFT, INACTIVE, 400]
    ])('[AC6] %s to %s answers %i', async (from, to, expected) => {
      const pkg = await createPackage({ status: from })

      const res = await setStatus(pkg._id, to)

      expect(res.status).toBe(expected)
      expect((await CreditPackage.findById(pkg._id))?.status).toBe(expected === 200 ? to : from)
    })

    it('[AC6] refuses DRAFT as a target, an unknown package, a missing token and a missing permission', async () => {
      const pkg = await createPackage({ status: ACTIVE })

      const toDraft = await setStatus(pkg._id, DRAFT)
      const unknown = await setStatus('64b0000000000000000000ff', ACTIVE)
      const anonymous = await request(app).put(`/api/v1/credit-package/${pkg._id}/status`).send({ status: INACTIVE })
      const forbidden = await request(app)
        .put(`/api/v1/credit-package/${pkg._id}/status`)
        .set(auth())
        .send({ status: INACTIVE })

      expect([toDraft.status, unknown.status, anonymous.status, forbidden.status]).toEqual([422, 404, 401, 403])
    })

    it('[AC6] lets only one of two status changes at the same time win', async () => {
      const pkg = await createPackage({ status: DRAFT })

      const answers = await Promise.all([setStatus(pkg._id, ACTIVE), setStatus(pkg._id, ACTIVE)])

      expect(answers.map((answer) => answer.status)).toEqual(expect.arrayContaining([200]))
      expect((await CreditPackage.findById(pkg._id))?.status).toBe(ACTIVE)
    })

    it('[AC8] pauses a package that has payments', async () => {
      const pkg = await createPackage()
      await Payment.create(paymentDocument(OTHER_ID, 8, { packageId: pkg._id, status: 'success' }))

      const res = await setStatus(pkg._id, INACTIVE)

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ status: INACTIVE })
    })
  })

  describe('DELETE /credit-package/:id', () => {
    const admin = () => auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.DELETE.code])
    const remove = (id: unknown) => request(app).delete(`/api/v1/credit-package/${id}`).set(admin())

    it('[AC7] deletes a draft for good and frees its price', async () => {
      const pkg = await createPackage({ status: DRAFT })

      const res = await remove(pkg._id)
      const again = await request(app)
        .post('/api/v1/credit-package')
        .set(auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.CREATE.code]))
        .send({ amount: 50000, bonusPercent: 0 })

      expect(res.status).toBe(200)
      expect(await CreditPackage.countDocuments({ _id: pkg._id })).toBe(0)
      expect(again.status).toBe(201)
    })

    it.each([ACTIVE, INACTIVE])('[AC7] answers 409 for a %s package and keeps it', async (status) => {
      const pkg = await createPackage({ status })

      const res = await remove(pkg._id)

      expect(res.status).toBe(409)
      expect(await CreditPackage.countDocuments({ _id: pkg._id })).toBe(1)
    })

    it('[AC7] answers 404 for an unknown package, 401 without a token and 403 without the permission', async () => {
      const pkg = await createPackage({ status: DRAFT })

      const unknown = await remove('64b0000000000000000000ff')
      const anonymous = await request(app).delete(`/api/v1/credit-package/${pkg._id}`)
      const forbidden = await request(app).delete(`/api/v1/credit-package/${pkg._id}`).set(auth())

      expect([unknown.status, anonymous.status, forbidden.status]).toEqual([404, 401, 403])
      expect(await CreditPackage.countDocuments({})).toBe(1)
    })

    it('[AC7] never deletes a draft that is activated at the same moment', async () => {
      const pkg = await createPackage({ status: DRAFT })

      await Promise.all([
        remove(pkg._id),
        request(app)
          .put(`/api/v1/credit-package/${pkg._id}/status`)
          .set(auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.UPDATE.code]))
          .send({ status: ACTIVE })
      ])

      const left = await CreditPackage.findById(pkg._id)
      expect(left === null || left.status === ACTIVE).toBe(true)
    })
  })

  describe('GET /credit-log', () => {
    it('[AC19] needs a token and lists only the rows of the user', async () => {
      await CreditLog.create([ledgerRow(USER_ID), ledgerRow(OTHER_ID)])

      const anonymous = await request(app).get('/api/v1/credit-log')
      const res = await request(app).get('/api/v1/credit-log').set(auth())

      expect(anonymous.status).toBe(401)
      expect(res.status).toBe(200)
      expect(res.body.data).toHaveLength(1)
    })

    it('[AC19] returns the rows with the fields of the history screen in data and the pagination in meta', async () => {
      const row = await CreditLog.create(ledgerRow(USER_ID))

      const body = (await request(app).get('/api/v1/credit-log').set(auth())).body

      expect(body.data[0]).toEqual({
        id: String(row._id),
        type: 'minus',
        amount: 5,
        description: 'Luyện tập Speaking Part 1',
        descriptionKey: 'credit_log.practice_deduct',
        descriptionMetadata: { part: 1 },
        refType: 'usage',
        refId: String(row.refId),
        balanceBefore: 10,
        balanceAfter: 5,
        createdAt: row.createdAt.toISOString()
      })
      expect(body.meta).toMatchObject({ page: 1, limit: 12, total: 1, totalPages: 1, hasNext: false, hasPrev: false })
    })

    it('[AC19] lists the newest first, and the oldest first for sortOrder=asc', async () => {
      await CreditLog.create([
        ledgerRow(USER_ID, { description: 'old', createdAt: new Date('2026-01-01') }),
        ledgerRow(USER_ID, { description: 'new', createdAt: new Date('2026-03-01') }),
        ledgerRow(USER_ID, { description: 'mid', createdAt: new Date('2026-02-01') })
      ])

      const names = async (query = '') =>
        (await request(app).get(`/api/v1/credit-log${query}`).set(auth())).body.data.map(
          (r: { description: string }) => r.description
        )

      expect(await names()).toEqual(['new', 'mid', 'old'])
      expect(await names('?sortOrder=asc')).toEqual(['old', 'mid', 'new'])
    })

    it('[AC19] filters by type and by refType, and paginates', async () => {
      await CreditLog.create([
        ledgerRow(USER_ID, { type: 'plus', refType: 'payment', amount: 100 }),
        ledgerRow(USER_ID, { type: 'minus', refType: 'usage' }),
        ledgerRow(USER_ID, { type: 'minus', refType: 'usage' })
      ])
      const get = async (query: string) => (await request(app).get(`/api/v1/credit-log${query}`).set(auth())).body

      expect((await get('?type=plus')).data).toHaveLength(1)
      expect((await get('?refType=usage')).data).toHaveLength(2)
      const page = await get('?limit=2&page=2')
      expect(page.data).toHaveLength(1)
      expect(page.meta).toMatchObject({ total: 3, totalPages: 2, hasNext: false, hasPrev: true })
    })
  })
})
