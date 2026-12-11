import mongoose from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { CREDIT_PACKAGE_LIMITS, CREDIT_PACKAGE_PERMISSION } from '~/modules/billing/package/credit-package.constants'
import { CreditPackage } from '~/modules/billing/package/credit-package.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createPackage, OTHER_ID, USER_ID } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'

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
    it('[AC7] is public and lists only the active packages by ascending price', async () => {
      await createPackage({ amount: 200000, points: 500 })
      await createPackage({ amount: 50000, points: 100 })
      await createPackage({ amount: 99000, points: 250, isActive: false })

      const res = await request(app).get('/api/v1/credit-package')

      expect(res.status).toBe(200)
      expect(res.body.data.map((p: { amount: number }) => p.amount)).toEqual([50000, 200000])
    })

    it('[AC7] returns the mapped packages without the internal fields', async () => {
      const pkg = await createPackage()

      const [item] = (await request(app).get('/api/v1/credit-package')).body.data

      expect(item).toEqual({ id: String(pkg._id), amount: 50000, points: 100, isActive: true })
    })
  })

  describe('POST /credit-package', () => {
    const admin = () => auth(USER_ID, [CREDIT_PACKAGE_PERMISSION.CREATE.code])
    const create = (body: object) => request(app).post('/api/v1/credit-package').set(admin()).send(body)

    it('[AC7] creates an active package for a user with the permission and answers it mapped', async () => {
      const res = await create({ amount: 50000, points: 100 })

      expect(res.status).toBe(201)
      expect(res.body.data).toEqual({ id: expect.any(String), amount: 50000, points: 100, isActive: true })
      expect(await CreditPackage.countDocuments({})).toBe(1)
    })

    it('[AC7] answers 403 for a signed-in user without the permission and creates nothing', async () => {
      const res = await request(app).post('/api/v1/credit-package').set(auth()).send({ amount: 1000, points: 1 })

      expect(res.status).toBe(403)
      expect(await CreditPackage.countDocuments({})).toBe(0)
    })

    it('[AC7] answers 401 without a token and 422 for a value that is not valid or out of bounds', async () => {
      const anonymous = await request(app).post('/api/v1/credit-package').send({ amount: 50000, points: 100 })
      const answers = await Promise.all(
        [
          { amount: CREDIT_PACKAGE_LIMITS.AMOUNT_MIN - 1, points: 100 },
          { amount: CREDIT_PACKAGE_LIMITS.AMOUNT_MAX + 1, points: 100 },
          { amount: 50000.5, points: 100 },
          { amount: 50000, points: CREDIT_PACKAGE_LIMITS.POINTS_MIN - 1 },
          { amount: 1000, points: CREDIT_PACKAGE_LIMITS.POINTS_MAX + 1 },
          { amount: 50000 }
        ].map(create)
      )

      expect([anonymous.status, ...answers.map((answer) => answer.status)]).toEqual([401, 422, 422, 422, 422, 422, 422])
      expect(await CreditPackage.countDocuments({})).toBe(0)
    })

    it('[AC7] refuses a package outside the bounds at the schema, so a script cannot store it', async () => {
      await expect(createPackage({ amount: 1000, points: 1_000_000_000 })).rejects.toThrow()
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
