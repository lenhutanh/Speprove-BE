import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Account } from '~/modules/account/account.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import type { CatalogUnitDto } from '~/modules/content/public'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { LEVEL_TEST_TYPE } from '~/modules/practice/mock-test/mock-test.constants'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { MockTestService } from '~/modules/practice/mock-test/mock-test.service'
import type { Practiced } from '~/modules/practice/mock-test/level-test.util'
import { createMockTestSchema } from '~/modules/practice/mock-test/mock-test.validation'
import { LevelTestService } from '~/modules/practice/public'
import { createAccount } from '../billing/billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import {
  bindListener,
  harness,
  oid,
  registerPracticeFakes,
  runJob,
  runLastJob,
  VALID_JUDGE_ANSWER
} from '../../support/practice-harness'

const levelTests = () => container.resolve(LevelTestService)
const startTest = async (...input: Parameters<LevelTestService['draft']>) =>
  levelTests().create(await levelTests().draft(...input))
const attempts = () => container.resolve(AttemptService)
const mocks = () => container.resolve(MockTestService)
const newLearner = async (balance = 0) => String((await createAccount(balance))._id)

const placement = (practiced: Practiced = new Map()) => ({ kind: LEVEL_TEST_TYPE.PLACEMENT, practiced })
const spoken = (...units: CatalogUnitDto[]) =>
  new Map(units.flatMap((unit) => unit.questions.map(({ questionId }) => [questionId, new Date()])))
const answerOf = (mockTestId: string, questionId: unknown) =>
  ({ questionId: String(questionId), audioFileId: String(oid()), mockTestId }) as never
const itemsOf = async (mockTestId: string) => (await MockTest.findById(mockTestId).lean())!.items

const answerAll = async (userId: string, mockTestId: string) => {
  const test = (await MockTest.findById(mockTestId).lean())!
  for (const item of test.items) {
    await attempts().submit(userId, answerOf(mockTestId, item.questionId))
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

    const test = await startTest(userId, placement())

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
    const topicOf = async (...avoid: CatalogUnitDto[]) => {
      const test = await startTest(userId, placement(spoken(...avoid)))
      return String((await MockTest.findById(test.id).lean())!.items[0].question.topicId)
    }

    expect(await topicOf(practiced)).toBe(medium.id)
    expect(await topicOf(practiced, medium)).toBe(hard.id)
    expect([practiced.id, medium.id]).toContain(await topicOf(practiced, medium, hard))
  })

  it('refuses to start without an active forecast or without enough questions', async () => {
    const userId = await newLearner()
    const start = () => startTest(userId, placement())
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
    const { id } = await startTest(userId, placement())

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
    const { id } = await startTest(userId, placement())
    harness.behavior.transcript = ''

    await answerAll(userId, id)

    expect(await levelTests().getById(id)).toMatchObject({ status: 'COMPLETED', answers: 6, wordless: 6 })
  })

  it('[AC35] cannot be ordered as a mock test, and is not in the list or the open session of mock tests', async () => {
    const userId = await newLearner(100)
    harness.addUnit(1)
    harness.addUnit(2)
    await startTest(userId, placement())

    expect(createMockTestSchema.safeParse({ body: { type: 'placement' } }).success).toBe(false)
    expect((await mocks().getList(userId, { page: 1, limit: 10 } as never)).data).toEqual([])
    expect(await mocks().getActiveSession(userId)).toBeNull()
  })

  it('[learning-path-v2 AC26] a milestone test has 9, 1 and 4 questions: new ones of the themes, then of others', async () => {
    const userId = await newLearner()
    const [theme, other] = [String(oid()), String(oid())]
    const inTheme = [1, 2].map(() => harness.addUnit(1, { questions: 4, themeId: theme }))
    const outside = harness.addUnit(1, { themeId: other })
    const known = harness.addUnit(1, { themeId: theme })
    const card = harness.addUnit(2, { questions: 5, themeId: other })
    const knownCard = harness.addUnit(2, { questions: 5, themeId: theme })

    const { id } = await startTest(userId, {
      kind: LEVEL_TEST_TYPE.MILESTONE,
      practiced: spoken(known, knownCard),
      themeIds: [theme]
    })

    const items = await itemsOf(id)
    expect(items.map((item) => item.part)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 3, 3, 3])
    const topics = items.slice(0, 9).map((item) => String(item.question.topicId))
    expect(new Set(topics.slice(0, 6))).toEqual(new Set(inTheme.map((unit) => unit.id)))
    expect(new Set(topics.slice(6))).toEqual(new Set([outside.id]))
    expect(String(items[9].questionId)).toBe(card.id)
    expect(items.slice(10).every((item) => String(item.question.parentId) === card.id)).toBe(true)
  })

  it('[learning-path-v2 AC26] takes the questions spoken longest ago when nothing is new', async () => {
    const userId = await newLearner()
    const topics = [1, 2, 3, 4].map(() => harness.addUnit(1))
    harness.addUnit(2, { questions: 4 })
    const practiced = new Map(
      topics.flatMap(({ questions }, index) =>
        questions.map(({ questionId }) => [questionId, new Date(Date.UTC(2026, 11, 4 - index))] as const)
      )
    )

    const { id } = await startTest(userId, { kind: LEVEL_TEST_TYPE.MILESTONE, practiced, themeIds: [] })

    const used = (await itemsOf(id)).slice(0, 9).map((item) => String(item.question.topicId))
    expect([...new Set(used)]).toEqual([topics[3].id, topics[2].id, topics[1].id])
  })

  it('[learning-path-v2 AC32] a milestone test takes no answer after 24 hours, other tests do', async () => {
    const userId = await newLearner()
    for (let index = 0; index < 3; index++) harness.addUnit(1)
    harness.addUnit(2, { questions: 4 })
    const milestone = await startTest(userId, {
      kind: LEVEL_TEST_TYPE.MILESTONE,
      practiced: new Map(),
      themeIds: []
    })
    const first = await startTest(userId, placement())
    const age = async (id: string, hours: number) => {
      const createdAt = new Date(Date.now() - hours * 60 * 60 * 1000)
      await MockTest.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { createdAt } })
    }
    const answerFirst = async (id: string) =>
      await attempts().submit(userId, answerOf(id, (await itemsOf(id))[0].questionId))

    await age(milestone.id, 23)
    expect(await levelTests().getById(milestone.id)).toMatchObject({ isExpired: false })
    expect(await mocks().getCurrentQuestion(userId, milestone.id)).toMatchObject({ isFinished: false })

    await age(milestone.id, 24)
    expect(await levelTests().getById(milestone.id)).toMatchObject({ isExpired: true })
    expect(await mocks().getCurrentQuestion(userId, milestone.id)).toMatchObject({ isFinished: true })
    await expect(answerFirst(milestone.id)).rejects.toMatchObject({ statusCode: 400 })

    await age(first.id, 48)
    expect(await answerFirst(first.id)).toMatchObject({ created: true })
  })

  describe('[learning-path-v2 AC33] an answer that could not be scored', () => {
    const failedTest = async () => {
      const userId = await newLearner(30)
      harness.addUnit(1)
      harness.addUnit(2)
      const { id } = await startTest(userId, placement())
      const items = await itemsOf(id)
      for (const [index, item] of items.entries()) {
        await attempts().submit(userId, answerOf(id, item.questionId))
        harness.behavior.llmRaw = index === 1 || index === 3 ? 'not json' : VALID_JUDGE_ANSWER
        await runLastJob()
      }
      harness.behavior.llmRaw = VALID_JUDGE_ANSWER
      return { userId, id, items }
    }

    it('keeps the test: the others are scored, and only the failed ones are asked again', async () => {
      const { userId, id, items } = await failedTest()

      expect(await MockTest.findById(id).lean()).toMatchObject({ status: 'RETRY', refundedAt: null })
      expect(await Attempt.countDocuments({ mockTestId: id, status: 'DONE' })).toBe(4)
      expect(harness.notifications.levelTestFailed).toEqual([{ userId, mockTestId: id }])
      expect(harness.notifications.refunded).toEqual([])
      expect(harness.emits.at(-1)).toMatchObject({ event: 'mock-test:updated', data: { status: 'RETRY' } })
      expect(await mocks().getCurrentQuestion(userId, id)).toMatchObject({
        isFinished: false,
        instruction: null,
        questionIndex: 1,
        question: { id: String(items[1].questionId) }
      })
    })

    it('scores the new recording, not the old transcript, and completes the test at no cost', async () => {
      const { userId, id, items } = await failedTest()
      const failed = (await Attempt.findOne({ mockTestId: id, order: 1 }).lean())!
      harness.behavior.transcript = 'A second recording with other words.'

      const again = await attempts().submit(userId, answerOf(id, items[1].questionId))
      expect(again.attempt.id).toBe(String(failed._id))
      expect(harness.jobs.score.at(-1)).toMatchObject({ attemptId: String(failed._id), runs: 1 })
      await runLastJob()
      expect(await MockTest.findById(id).lean()).toMatchObject({ status: 'RETRY' })
      expect(await mocks().getCurrentQuestion(userId, id)).toMatchObject({ questionIndex: 3 })

      await attempts().submit(userId, answerOf(id, items[3].questionId))
      expect(await MockTest.findById(id).lean()).toMatchObject({ status: 'PROCESSING' })
      await runLastJob()
      await mocks().aggregate(id)

      const stored = await Attempt.findById(failed._id).lean()
      expect(stored).toMatchObject({ status: 'DONE', summary: { overall: 6.5 } })
      expect(stored?.failure ?? null).toBeNull()
      expect(await AttemptAnalysis.findOne({ attemptId: failed._id }).lean()).toMatchObject({
        asr: { rawText: 'A second recording with other words.' },
        judgements: [expect.anything()]
      })
      expect(await levelTests().getById(id)).toMatchObject({ status: 'COMPLETED', answers: 6 })
      expect(await Attempt.countDocuments({ mockTestId: id })).toBe(6)
      expect(await CreditLog.countDocuments()).toBe(0)
      expect((await Account.findById(userId))?.balance).toBe(30)
    })

    it('takes both answers when they are sent at the same time, and one of the same question sent twice', async () => {
      const { userId, id, items } = await failedTest()
      const send = (index: number) => attempts().submit(userId, answerOf(id, items[index].questionId))

      const results = await Promise.allSettled([send(1), send(1), send(3)])

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(2)
      expect(await MockTest.findById(id).lean()).toMatchObject({ status: 'PROCESSING' })
    })

    it('ignores a late job of the old recording', async () => {
      const { userId, id, items } = await failedTest()
      const oldJob = harness.jobs.score[1]
      await attempts().submit(userId, answerOf(id, items[1].questionId))
      harness.calls.stt = 0

      await runJob(oldJob)

      expect(harness.calls.stt).toBe(0)
      expect(await Attempt.findOne({ mockTestId: id, order: 1 }).lean()).toMatchObject({ status: 'PENDING' })
    })
  })
})
