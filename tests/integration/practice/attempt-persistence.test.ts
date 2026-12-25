import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptRepository } from '~/modules/practice/attempt/attempt.repository'
import { createAccount } from '../billing/billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { oid, registerPracticeFakes } from '../../support/practice-harness'

const base = (overrides: Record<string, unknown> = {}) => ({
  userId: oid(),
  kind: 'PRACTICE',
  questionId: oid(),
  audioFileId: oid(),
  part: 1,
  order: 0,
  question: { content: 'Q?', part: 1, bulletPoints: [] },
  ...overrides
})

const winning = (plan: unknown): string[] => {
  const stages: string[] = []
  const visit = (node: unknown) => {
    if (!node || typeof node !== 'object') return
    const item = node as Record<string, unknown>
    if (item.stage) stages.push(String(item.stage))
    Object.values(item).forEach(visit)
  }
  visit(plan)
  return stages
}

describe('attempt persistence', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
    await Attempt.syncIndexes()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  it('[AC3] allows each defined transition and rejects every other one', async () => {
    const repository = container.resolve(AttemptRepository)
    const all = ['PENDING', 'SCORING', 'DONE', 'FAILED'] as const
    const allowed: Record<string, string[]> = {
      // An answer of a level test that is recorded again
      PENDING: ['FAILED'],
      SCORING: ['PENDING'],
      DONE: ['SCORING'],
      FAILED: ['PENDING', 'SCORING']
    }

    for (const from of all) {
      for (const to of all) {
        const created = await Attempt.create(base({ status: from }))
        const result = await repository.transition(created.id, to)
        expect(result !== null, `${from} to ${to}`).toBe(allowed[to].includes(from))
      }
    }
  })

  it('[AC3] a transition can add a condition and leaves the document alone when it does not match', async () => {
    const repository = container.resolve(AttemptRepository)
    const created = await Attempt.create(base({ status: 'SCORING', refundedAt: new Date() }))

    const result = await repository.transition(created.id, 'FAILED', {}, { refundedAt: null })

    expect(result).toBeNull()
    expect((await Attempt.findById(created.id))?.status).toBe('SCORING')
  })

  it('[AC7] one answer per position and per question inside a mock test, and none of that for practice', async () => {
    const mockTestId = oid()
    const questionId = oid()
    await Attempt.create(base({ mockTestId, order: 0, questionId }))

    await expect(Attempt.create(base({ mockTestId, order: 0 }))).rejects.toMatchObject({ code: 11000 })
    await expect(Attempt.create(base({ mockTestId, order: 1, questionId }))).rejects.toMatchObject({ code: 11000 })
    await Attempt.create(base({ mockTestId, order: 1 }))
    await Attempt.create(base({ mockTestId: null, questionId }))
    await Attempt.create(base({ mockTestId: null, questionId }))
    expect(await Attempt.countDocuments({})).toBe(4)
  })

  it('[AC13] one idempotency key per user, any number of attempts without a key', async () => {
    const userId = oid()
    await Attempt.create(base({ userId, idempotencyKey: 'k' }))

    await expect(Attempt.create(base({ userId, idempotencyKey: 'k' }))).rejects.toMatchObject({ code: 11000 })
    await Attempt.create(base({ idempotencyKey: 'k' }))
    await Attempt.create(base({ userId }))
    await Attempt.create(base({ userId }))
    expect(await Attempt.countDocuments({})).toBe(4)
  })

  it('[learning-path AC35] needs a known kind', async () => {
    await expect(Attempt.create(base({ kind: undefined }))).rejects.toThrow(/kind/)
    await expect(Attempt.create(base({ kind: 'OTHER' }))).rejects.toThrow(/kind/)
    await Attempt.create(base({ kind: 'LEVEL_TEST' }))
  })

  it('[learning-path AC35] the count of answers per day reads the index only', async () => {
    await Attempt.create(base())
    const { executionStats } = (await Attempt.find({ createdAt: { $gte: new Date(0) } })
      .select({ _id: 0, createdAt: 1, kind: 1 })
      .explain('executionStats')) as unknown as {
      executionStats: { nReturned: number; totalDocsExamined: number }
    }

    expect([executionStats.nReturned, executionStats.totalDocsExamined]).toEqual([1, 0])
  })

  it('[AC8] the history, leaderboard and reconciler queries use an index', async () => {
    await createAccount(0)
    const userId = oid()
    const questionId = oid()
    await Attempt.create(base({ userId, questionId }))

    const plans = await Promise.all([
      Attempt.find({ userId, mockTestId: null }).sort({ createdAt: -1 }).explain('queryPlanner'),
      Attempt.find({ questionId, status: 'DONE', isPublic: true })
        .sort({ 'summary.overall': -1 })
        .limit(10)
        .explain('queryPlanner'),
      Attempt.find({ status: 'PENDING', updatedAt: { $lt: new Date() } })
        .sort({ updatedAt: 1 })
        .explain('queryPlanner')
    ])

    for (const plan of plans) {
      const stages = winning((plan as { queryPlanner: { winningPlan: unknown } }).queryPlanner.winningPlan)
      expect(stages).toContain('IXSCAN')
      expect(stages).not.toContain('COLLSCAN')
    }
  })
})
