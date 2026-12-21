import mongoose from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { runWithRequestId, setActorId } from '~/core/context/request-context'
import { logger } from '~/core/logging/logger'
import { createApp } from '~/main/app'
import {
  PRICING_LIMITS,
  PRICING_PERMISSION,
  PRICING_SEED,
  PRICING_TYPE
} from '~/modules/billing/pricing/pricing.constants'
import { PricingRule } from '~/modules/billing/pricing/pricing.model'
import { PricingService } from '~/modules/billing/pricing/pricing.service'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenForUser } from '../../support/tokens'
import { USER_ID } from './billing.fixtures'

describe('pricing rule model', () => {
  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('refuses a second rule for the same type and part', async () => {
    await PricingRule.create({ type: PRICING_TYPE.PRACTICE, part: 1, points: 5 })
    await expect(PricingRule.create({ type: PRICING_TYPE.PRACTICE, part: 1, points: 6 })).rejects.toThrow(/duplicate/i)
  })

  it('accepts one whole-test rule per type and refuses a second', async () => {
    await PricingRule.create({ type: PRICING_TYPE.MOCK, part: null, points: 100 })
    await expect(PricingRule.create({ type: PRICING_TYPE.MOCK, part: null, points: 90 })).rejects.toThrow(/duplicate/i)
  })

  it('stores a missing part as null', async () => {
    const rule = await PricingRule.create({ type: PRICING_TYPE.MOCK, points: 100 })
    expect(rule.part).toBeNull()
  })

  it('refuses a practice rule without a part and a part outside 1 to 3', async () => {
    await expect(PricingRule.create({ type: PRICING_TYPE.PRACTICE, part: null, points: 5 })).rejects.toThrow()
    await expect(PricingRule.create({ type: PRICING_TYPE.PRACTICE, points: 5 })).rejects.toThrow()
    await expect(PricingRule.create({ type: PRICING_TYPE.MOCK, part: 4, points: 5 })).rejects.toThrow()
    await expect(PricingRule.create({ type: PRICING_TYPE.MOCK, part: 0, points: 5 })).rejects.toThrow()
  })

  it('refuses a type outside the catalog', async () => {
    await expect(PricingRule.create({ type: 'FULL', part: 1, points: 5 })).rejects.toThrow()
  })

  it('refuses points outside the limits and non-integers', async () => {
    const base = { type: PRICING_TYPE.PRACTICE, part: 1 }
    await expect(PricingRule.create({ ...base, points: PRICING_LIMITS.POINTS_MIN - 1 })).rejects.toThrow()
    await expect(PricingRule.create({ ...base, points: PRICING_LIMITS.POINTS_MAX + 1 })).rejects.toThrow()
    await expect(PricingRule.create({ ...base, points: 1.5 })).rejects.toThrow()
  })
})

describe('pricing service', () => {
  let service: PricingService

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    service = container.resolve(PricingService)
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
  })

  it('[AC6] lists the 7 rules in the fixed order with no audit field', async () => {
    const list = await service.getList()
    expect(list.map(({ type, part, points }) => ({ type, part, points }))).toEqual(PRICING_SEED)
    for (const rule of list) {
      expect(Object.keys(rule).sort()).toEqual(['id', 'part', 'points', 'type'])
    }
  })

  it('[AC6] keeps the fixed order whatever the insert order', async () => {
    await PricingRule.deleteMany({})
    await PricingRule.insertMany([...PRICING_SEED].reverse().map((rule) => ({ ...rule })))
    const list = await service.getList()
    expect(list.map((rule) => [rule.type, rule.part])).toEqual(PRICING_SEED.map((rule) => [rule.type, rule.part]))
  })

  it('[AC2] quotes each of the 7 rules', async () => {
    for (const rule of PRICING_SEED) {
      await expect(service.quote({ type: rule.type, part: rule.part })).resolves.toBe(rule.points)
    }
  })

  it('[AC2] refuses a quote when the rule is missing', async () => {
    await PricingRule.deleteMany({ type: PRICING_TYPE.PRACTICE, part: 2 })
    await expect(service.quote({ type: PRICING_TYPE.PRACTICE, part: 2 })).rejects.toMatchObject({ statusCode: 500 })
  })

  it('[AC5] the next quote uses the updated price', async () => {
    const [rule] = await service.getList()
    await service.update(rule.id, 9)
    await expect(service.quote({ type: rule.type, part: rule.part })).resolves.toBe(9)
  })

  it('[AC9] returns the updated rule, records the actor and logs the old and the new price', async () => {
    const [rule] = await service.getList()
    const actorId = new mongoose.Types.ObjectId().toString()
    const info = vi.spyOn(logger, 'info')

    const updated = await runWithRequestId('req-1', () => {
      setActorId(actorId)
      return service.update(rule.id, 12)
    })

    expect(updated).toEqual({ id: rule.id, type: rule.type, part: rule.part, points: 12 })
    const row = await PricingRule.findById(rule.id).lean()
    expect(String(row?.updatedBy)).toBe(actorId)
    expect(info).toHaveBeenCalledWith(
      '[Pricing] price changed',
      expect.objectContaining({ actorId, type: rule.type, part: rule.part, from: rule.points, to: 12 })
    )
  })

  it('[AC9] answers 404 for an unknown rule', async () => {
    await expect(service.update(new mongoose.Types.ObjectId().toString(), 9)).rejects.toMatchObject({
      statusCode: 404
    })
  })

  it('[AC1] the point limits are 1 to 1000', () => {
    expect([PRICING_LIMITS.POINTS_MIN, PRICING_LIMITS.POINTS_MAX]).toEqual([1, 1000])
  })
})

describe('pricing routes', () => {
  let app: ReturnType<typeof createApp>

  const auth = (permissions: string[] = []) => ({
    Authorization: `Bearer ${accessTokenForUser(USER_ID, permissions)}`
  })
  const admin = () => auth([PRICING_PERMISSION.UPDATE.code])
  const ruleId = async () => String((await PricingRule.findOne({}).lean())?._id)
  const put = async (body: unknown, headers = admin(), id?: string) =>
    request(app)
      .put(`/api/v1/pricing/${id ?? (await ruleId())}`)
      .set(headers)
      .send(body as object)

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
  })

  describe('GET /pricing', () => {
    it('[AC6] is public and answers the 7 rules in order', async () => {
      const res = await request(app).get('/api/v1/pricing')

      expect(res.status).toBe(200)
      expect(res.body.data).toHaveLength(7)
      expect(
        res.body.data.map((rule: { type: string; part: number | null; points: number }) => [
          rule.type,
          rule.part,
          rule.points
        ])
      ).toEqual(PRICING_SEED.map((rule) => [rule.type, rule.part, rule.points]))
      expect(res.body.data[0]).toEqual({ id: expect.any(String), type: 'PRACTICE', part: 1, points: 5 })
    })

    it('[AC6] answers the rules that exist and never adds a missing one', async () => {
      await PricingRule.deleteMany({ type: PRICING_TYPE.MOCK })
      const res = await request(app).get('/api/v1/pricing')
      expect(res.body.data).toHaveLength(3)
    })
  })

  describe('PUT /pricing/:id', () => {
    it('[AC9] changes the points of one rule and records the admin', async () => {
      const res = await put({ points: 25 })

      expect(res.status).toBe(200)
      expect(res.body.data).toEqual({ id: expect.any(String), type: 'PRACTICE', part: 1, points: 25 })
      const row = await PricingRule.findById(res.body.data.id).lean()
      expect(row?.points).toBe(25)
      expect(String(row?.updatedBy)).toBe(USER_ID)
      expect(await PricingRule.countDocuments({ points: 25 })).toBe(1)
    })

    it('[AC9] answers 401 without a token and 403 without the permission, and changes nothing', async () => {
      const id = await ruleId()
      const anonymous = await request(app).put(`/api/v1/pricing/${id}`).send({ points: 25 })
      const denied = await put({ points: 25 }, auth())

      expect([anonymous.status, denied.status]).toEqual([401, 403])
      expect((await PricingRule.findById(id).lean())?.points).toBe(5)
    })

    it('[AC9] answers 404 for an unknown rule and 422 for a bad id', async () => {
      const unknown = await put({ points: 25 }, admin(), new mongoose.Types.ObjectId().toString())
      const bad = await put({ points: 25 }, admin(), 'abc')
      expect([unknown.status, bad.status]).toEqual([404, 422])
    })

    it.each([
      ['zero', { points: 0 }],
      ['above the limit', { points: PRICING_LIMITS.POINTS_MAX + 1 }],
      ['a fraction', { points: 1.5 }],
      ['a string', { points: '25' }],
      ['an operator object', { points: { $gt: 0 } }],
      ['no points', {}],
      ['an extra type field', { points: 25, type: 'MOCK' }],
      ['an extra updatedBy field', { points: 25, updatedBy: USER_ID }]
    ])('[AC9] answers 422 for %s and changes nothing', async (_name, body) => {
      const id = await ruleId()
      const res = await put(body, admin(), id)

      expect(res.status).toBe(422)
      const row = await PricingRule.findById(id).lean()
      expect(row?.points).toBe(5)
      expect(row?.type).toBe('PRACTICE')
    })

    it('[AC9] has no POST and no DELETE route', async () => {
      const id = await ruleId()
      const post = await request(app).post('/api/v1/pricing').set(admin()).send({ points: 5 })
      const del = await request(app).delete(`/api/v1/pricing/${id}`).set(admin())
      expect([post.status, del.status]).toEqual([404, 404])
    })
  })
})
