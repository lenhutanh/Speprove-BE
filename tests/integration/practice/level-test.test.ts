import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Account } from '~/modules/account/account.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { LEVEL_TEST_TYPE } from '~/modules/practice/mock-test/mock-test.constants'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { MockTestService } from '~/modules/practice/mock-test/mock-test.service'
import { createMockTestSchema } from '~/modules/practice/mock-test/mock-test.validation'
import { LevelTestService } from '~/modules/practice/public'
import { createAccount } from '../billing/billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import { bindListener, harness, oid, registerPracticeFakes, runJob } from '../../support/practice-harness'

const levelTests = () => container.resolve(LevelTestService)
const startTest = async (...input: Parameters<LevelTestService['draft']>) =>
  levelTests().create(await levelTests().draft(...input))
const mocks = () => container.resolve(MockTestService)
const newLearner = async (balance = 0) => String((await createAccount(balance))._id)

const answerAll = async (userId: string, mockTestId: string) => {
  const test = (await MockTest.findById(mockTestId).lean())!
  for (const item of test.items) {
    const body = { questionId: String(item.questionId), audioFileId: String(oid()), mockTestId }
    await container.resolve(AttemptService).submit(userId, body as never)
  }
  for (const job of harness.jobs.score.splice(0)) await runJob(job)
  await mocks().aggregate(mockTestId)
}

describe('level test', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
    bindListener()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
    harness.reset()
  })

  it('[AC6] has 3 questions of one topic, a cue card and 2 of its Part 3 questions, and costs nothing', async () => {
    const userId = await newLearner()
    const topic = harness.addUnit(1, { questions: 5 })
    const card = harness.addUnit(2, { questions: 4 })

    const test = await startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, [])

    const { items } = (await MockTest.findById(test.id).lean())!
    expect(items.map((item) => item.part)).toEqual([1, 1, 1, 2, 3, 3])
    expect(new Set(items.map((item) => String(item.questionId))).size).toBe(6)
    expect(items.slice(0, 3).every((item) => String(item.question.topicId) === topic.id)).toBe(true)
    expect(String(items[3].questionId)).toBe(card.id)
    expect(items.slice(4).every((item) => String(item.question.parentId) === card.id)).toBe(true)
    expect(test).toMatchObject({ kind: 'placement', status: 'NOT_STARTED', result: null, answers: 6 })
    expect(await CreditLog.countDocuments()).toBe(0)
  })

  it('[AC6, AC25] prefers MEDIUM content that the learner has not practiced, then any other', async () => {
    const userId = await newLearner()
    const practiced = harness.addUnit(1)
    const hard = harness.addUnit(1, { difficulty: 'HARD' })
    const medium = harness.addUnit(1)
    harness.addUnit(2)
    const topicOf = async (avoid: string[]) => {
      const test = await startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, avoid)
      return String((await MockTest.findById(test.id).lean())!.items[0].question.topicId)
    }

    expect(await topicOf([practiced.id])).toBe(medium.id)
    expect(await topicOf([practiced.id, medium.id])).toBe(hard.id)
    expect([practiced.id, medium.id]).toContain(await topicOf([practiced.id, medium.id, hard.id]))
  })

  it('refuses to start without an active forecast or without enough questions', async () => {
    const userId = await newLearner()
    const start = () => startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, [])
    await expect(start()).rejects.toMatchObject({ statusCode: 404 })

    harness.addUnit(1, { questions: 2 })
    harness.addUnit(2)
    await expect(start()).rejects.toMatchObject({ code: ERROR_CODES.BUSINESS_RULE_VIOLATION.code })
    expect(await MockTest.countDocuments()).toBe(0)
  })

  it('[AC11, AC35] is scored like a mock test, keeps the unrounded average, and its answers are LEVEL_TEST', async () => {
    const userId = await newLearner()
    harness.addUnit(1)
    harness.addUnit(2)
    const { id } = await startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, [])

    await answerAll(userId, id)

    const test = await levelTests().getById(id)
    expect(test).toMatchObject({ status: 'COMPLETED', wordless: 0, result: { fluency: 6, lexical: 7, grammar: 5 } })
    const { overall, average } = test!.result!
    expect(Math.abs(average! - overall!)).toBeLessThanOrEqual(0.25)
    expect(await Attempt.distinct('kind')).toEqual(['LEVEL_TEST'])
    expect(harness.notifications.completed).toEqual([{ userId, mockTestId: id, isLevelTest: true }])
    expect(await CreditLog.countDocuments()).toBe(0)
  })

  it('[AC10] counts the answers without words', async () => {
    const userId = await newLearner()
    harness.addUnit(1)
    harness.addUnit(2)
    const { id } = await startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, [])
    harness.behavior.transcript = ''

    await answerAll(userId, id)

    expect(await levelTests().getById(id)).toMatchObject({ status: 'COMPLETED', answers: 6, wordless: 6 })
  })

  it('[AC35] cannot be ordered as a mock test, and is not in the list or the open session of mock tests', async () => {
    const userId = await newLearner(100)
    harness.addUnit(1)
    harness.addUnit(2)
    await startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, [])

    expect(createMockTestSchema.safeParse({ body: { type: 'placement' } }).success).toBe(false)
    expect((await mocks().getList(userId, { page: 1, limit: 10 } as never)).data).toEqual([])
    expect(await mocks().getActiveSession(userId)).toBeNull()
  })

  it('[AC9] a failed one writes no ledger row, is not marked as refunded, and says it can be retaken instead of refunded', async () => {
    const userId = await newLearner(30)
    harness.addUnit(1)
    harness.addUnit(2)
    const { id } = await startTest(userId, LEVEL_TEST_TYPE.PLACEMENT, [])
    harness.behavior.llmRaw = 'not json'

    await answerAll(userId, id)

    expect(await MockTest.findById(id).lean()).toMatchObject({ status: 'FAILED', refundedAt: null })
    expect(await CreditLog.countDocuments()).toBe(0)
    expect((await Account.findById(userId))?.balance).toBe(30)
    expect(harness.notifications.refunded).toEqual([])
    expect(harness.notifications.levelTestFailed).toEqual([{ userId, mockTestId: id }])
    expect(harness.emits.at(-1)).toMatchObject({ event: 'mock-test:updated', data: { status: 'FAILED' } })
  })
})
