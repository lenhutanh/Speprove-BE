import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Account } from '~/modules/account/account.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { MOCK_TEST_TYPE } from '~/modules/practice/mock-test/mock-test.constants'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { MockTestRepository } from '~/modules/practice/mock-test/mock-test.repository'
import { MockTestService } from '~/modules/practice/mock-test/mock-test.service'
import { Notifier } from '~/modules/practice/notifier.service'
import { PracticeListener } from '~/modules/practice/practice-listener.service'
import { ReconcileService } from '~/modules/practice/reconcile.service'
import { RefundService } from '~/modules/practice/refund.service'
import { createAccount } from '../billing/billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import { bindListener, harness, oid, registerPracticeFakes, runJob } from '../../support/practice-harness'

const mocks = () => container.resolve(MockTestService)
const attempts = () => container.resolve(AttemptService)
const stored = (id: string) => MockTest.findById(id).lean()

const createMock = async (userId: string) => {
  const topicId = String(oid())
  harness.selection.topics = [{ id: topicId }]
  harness.selection.part1[topicId] = [0, 1, 2].map(() => ({ questionId: harness.addQuestion(1) }))
  return await mocks().create(userId, { type: MOCK_TEST_TYPE.MOCK_PART_1 } as never)
}

const createCueCardMock = async (userId: string) => {
  harness.selection.part2 = { questionId: harness.addQuestion(2) }
  return await mocks().create(userId, { type: MOCK_TEST_TYPE.MOCK_PART_2 } as never)
}

const answerAll = async (userId: string, mockTestId: string) => {
  const test = (await stored(mockTestId))!
  for (const item of test.items) {
    await attempts().submit(userId, {
      questionId: String(item.questionId),
      audioFileId: String(oid()),
      mockTestId
    } as never)
  }
}

const drainScoring = async () => {
  bindListener()
  const jobs = [...harness.jobs.score]
  harness.jobs.score = []
  for (const job of jobs) await runJob(job)
}

describe('mock test flow', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
    harness.reset()
  })

  it('[learning-path AC35] gives each answer the kind of what it answers, never one sent by the caller', async () => {
    const userId = String((await createAccount(100))._id)
    const mock = await createMock(userId)
    await answerAll(userId, mock.id)
    const questionId = harness.addQuestion(1)
    await attempts().submit(userId, { questionId, audioFileId: String(oid()), kind: 'LEVEL_TEST' } as never)

    expect(await Attempt.distinct('kind', { mockTestId: mock.id })).toEqual(['MOCK_TEST'])
    expect(await Attempt.distinct('kind', { mockTestId: null })).toEqual(['PRACTICE'])
  })

  it('[AC5, AC6] stores the picked questions as snapshots on the mock test', async () => {
    const account = await createAccount(100)

    const created = await createMock(String(account._id))

    const test = await stored(created.id)
    expect(test?.items.map((item) => item.order)).toEqual([0, 1, 2])
    expect(test?.items[0].question).toMatchObject({ part: 1, topicName: 'Music' })
    expect(test).toMatchObject({ status: 'NOT_STARTED', currentQuestionIndex: 0 })
  })

  it('[AC7] every answer queues one job, moves the index on, and the last one moves the test to PROCESSING', async () => {
    const account = await createAccount(100)
    const created = await createMock(String(account._id))

    const userId = String(account._id)
    const test = (await stored(created.id))!
    await attempts().submit(userId, {
      questionId: String(test.items[0].questionId),
      audioFileId: String(oid()),
      mockTestId: created.id
    } as never)
    expect(await stored(created.id)).toMatchObject({ status: 'IN_PROGRESS', currentQuestionIndex: 1 })

    await attempts().submit(userId, {
      questionId: String(test.items[1].questionId),
      audioFileId: String(oid()),
      mockTestId: created.id
    } as never)
    await attempts().submit(userId, {
      questionId: String(test.items[2].questionId),
      audioFileId: String(oid()),
      mockTestId: created.id
    } as never)

    expect(await stored(created.id)).toMatchObject({ status: 'PROCESSING', currentQuestionIndex: 3 })
    expect(harness.jobs.score).toHaveLength(3)
    expect(await CreditLog.countDocuments({ type: 'minus' })).toBe(1)
  })

  describe('[learner-redesign AC15] notes of a cue card', () => {
    it('are kept, given with the question after a reload and shown in the result', async () => {
      const userId = String((await createAccount(100))._id)
      const mock = await createCueCardMock(userId)
      const { questionId } = (await stored(mock.id))!.items[0]

      await mocks().saveNote(userId, mock.id, { questionId: String(questionId), note: 'park, quiet, 2019' })

      expect((await mocks().getCurrentQuestion(userId, mock.id)).question).toMatchObject({ note: 'park, quiet, 2019' })
      await answerAll(userId, mock.id)
      expect((await mocks().getDetails(userId, mock.id)).items?.[0].note).toBe('park, quiet, 2019')
    })

    it('cannot be changed by another user, after the test is sent, or for a question without a cue card', async () => {
      const userId = String((await createAccount(200))._id)
      const mock = await createCueCardMock(userId)
      const body = { questionId: String((await stored(mock.id))!.items[0].questionId), note: 'x' }

      await expect(mocks().saveNote(String(oid()), mock.id, body)).rejects.toMatchObject({ statusCode: 403 })
      await answerAll(userId, mock.id)
      await expect(mocks().saveNote(userId, mock.id, body)).rejects.toMatchObject({ statusCode: 400 })

      const partOne = await createMock(userId)
      const spoken = String((await stored(partOne.id))!.items[0].questionId)
      await expect(mocks().saveNote(userId, partOne.id, { questionId: spoken, note: 'x' })).rejects.toMatchObject({
        statusCode: 400
      })
    })
  })

  it('[AC7] refuses an answer for a question that is not the next one, and from another user', async () => {
    const account = await createAccount(100)
    const created = await createMock(String(account._id))
    const test = (await stored(created.id))!

    await expect(
      attempts().submit(String(account._id), {
        questionId: String(test.items[2].questionId),
        audioFileId: String(oid()),
        mockTestId: created.id
      } as never)
    ).rejects.toMatchObject({ statusCode: 400 })
    await expect(
      attempts().submit(String(oid()), {
        questionId: String(test.items[0].questionId),
        audioFileId: String(oid()),
        mockTestId: created.id
      } as never)
    ).rejects.toMatchObject({ statusCode: 403 })
    expect(await Attempt.countDocuments({})).toBe(0)
  })

  it('[AC9, AC22a] completes with the aggregated result and notifies once', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)

    await drainScoring()
    expect(harness.jobs.aggregate).toHaveLength(1)
    await mocks().aggregate(created.id)
    await mocks().aggregate(created.id)

    const test = await stored(created.id)
    expect(test?.status).toBe('COMPLETED')
    expect(test?.result).toMatchObject({ overall: 6.5, estimated: false })
    expect(test?.finishedAt).toBeTruthy()
    expect(harness.notifications.completed).toHaveLength(1)
    expect(harness.emits.filter((emit) => emit.event === 'attempt:updated')).toEqual([])
  })

  it('[AC22a] a completion notification that fails does not undo COMPLETED', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    await drainScoring()
    const spy = vi.spyOn(container.resolve(Notifier), 'mockTestCompleted').mockRejectedValue(new Error('mail down'))

    await mocks().aggregate(created.id)

    spy.mockRestore()
    expect((await stored(created.id))?.status).toBe('COMPLETED')
  })

  it('[AC9] does not queue the aggregation twice when two answers finish together', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)

    await drainScoring()
    await mocks().refreshStatus(created.id)
    await mocks().refreshStatus(created.id)

    expect(harness.jobs.aggregate).toHaveLength(1)
  })

  it('[AC19] the first answer that fails for good fails the whole test at once and refunds it once', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    harness.behavior.llmRaw = 'not json'

    await drainScoring()

    const test = await stored(created.id)
    expect(test).toMatchObject({ status: 'FAILED' })
    expect(test?.refundedAt).toBeTruthy()
    expect(test?.failures).toHaveLength(1)
    expect(test?.failures[0]).toMatchObject({ stage: 'JUDGE', code: 'OUTPUT_INVALID' })
    expect((await Account.findById(account._id))?.balance).toBe(100)
    expect(await CreditLog.countDocuments({ type: 'plus' })).toBe(1)
    expect(harness.notifications.refunded).toHaveLength(1)
    expect(harness.jobs.aggregate).toHaveLength(0)
  })

  it('[AC19] the answers still waiting are stopped and cost no provider call', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    harness.behavior.llmRaw = 'not json'

    await drainScoring()

    const stored3 = await Attempt.find({ mockTestId: created.id }).lean()
    expect(stored3.map((attempt) => attempt.status)).toEqual(['FAILED', 'FAILED', 'FAILED'])
    expect(harness.calls.stt).toBe(1)
    expect(harness.calls.llm).toBe(2)
  })

  it('[AC19] a result that arrives after the test failed changes neither the test nor the money', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    const [first, second] = await Attempt.find({ mockTestId: created.id }).sort({ order: 1 }).lean()
    const refunds = container.resolve(RefundService)
    await Attempt.updateOne({ _id: second._id }, { $set: { status: 'SCORING' } })

    await refunds.failMockTestAttempt(String(first._id), {
      stage: 'ASR',
      code: 'PROVIDER_UNAVAILABLE',
      message: 'down',
      at: new Date()
    })
    await container.resolve(PracticeListener).onCompleted({
      attemptId: String(second._id),
      result: {
        overall: 7,
        fluency: 7,
        pronunciation: 7,
        lexical: 7,
        grammar: 7,
        confidence: 1,
        estimated: false
      } as never
    })

    expect((await Attempt.findById(second._id))?.status).toBe('FAILED')
    expect(await stored(created.id)).toMatchObject({ status: 'FAILED' })
    expect(await CreditLog.countDocuments({ type: 'plus' })).toBe(1)
    expect(harness.jobs.aggregate).toHaveLength(0)
  })

  it('[AC19] two answers failing in the same moment give one refund and one entry in failures', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    const [first, second] = await Attempt.find({ mockTestId: created.id }).sort({ order: 1 }).lean()
    const refunds = container.resolve(RefundService)
    const failure = { stage: 'ASR', code: 'PROVIDER_UNAVAILABLE', message: 'down', at: new Date() }

    await Promise.all([
      refunds.failMockTestAttempt(String(first._id), failure),
      refunds.failMockTestAttempt(String(second._id), failure)
    ])

    const test = await stored(created.id)
    expect(test?.status).toBe('FAILED')
    expect(test?.failures).toHaveLength(1)
    expect(await CreditLog.countDocuments({ type: 'plus' })).toBe(1)
    expect((await Account.findById(account._id))?.balance).toBe(100)
    expect(harness.notifications.refunded).toHaveLength(1)
  })

  it('[AC19] a failure in the middle of the test stops it: later answers are refused and not charged', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    const test = (await stored(created.id))!
    const first = await attempts().submit(userId, {
      questionId: String(test.items[0].questionId),
      audioFileId: String(oid()),
      mockTestId: created.id
    } as never)

    await container.resolve(RefundService).failMockTestAttempt(first.attempt.id, {
      stage: 'ASR',
      code: 'PROVIDER_UNAVAILABLE',
      message: 'down',
      at: new Date()
    })

    expect(await stored(created.id)).toMatchObject({ status: 'FAILED', currentQuestionIndex: 1 })
    await expect(
      attempts().submit(userId, {
        questionId: String(test.items[1].questionId),
        audioFileId: String(oid()),
        mockTestId: created.id
      } as never)
    ).rejects.toMatchObject({ statusCode: 400 })
    expect(await Attempt.countDocuments({ mockTestId: created.id })).toBe(1)
    expect(harness.jobs.score).toHaveLength(1)
    expect(await CreditLog.countDocuments({ type: 'minus' })).toBe(1)
  })

  it('[AC20b] an answer that loses the race against the failure is refused inside the transaction', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    const service = container.resolve(AttemptService) as unknown as {
      advanceMockTest(id: string, target: { order: number; isLast: boolean }): Promise<void>
    }
    await MockTest.updateOne({ _id: created.id }, { $set: { status: 'FAILED', refundedAt: new Date() } })

    await expect(service.advanceMockTest(created.id, { order: 0, isLast: false })).rejects.toMatchObject({
      statusCode: 400
    })
    expect((await stored(created.id))?.currentQuestionIndex).toBe(0)
  })

  it('[AC20] the reconciler fails a stuck answer of a mock test and refunds the test', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    const [first] = await Attempt.find({ mockTestId: created.id }).sort({ order: 1 }).lean()
    await Attempt.updateOne({ _id: first._id }, { $set: { status: 'SCORING' } })
    await Attempt.collection.updateOne({ _id: first._id }, { $set: { updatedAt: new Date(Date.now() - 16 * 60_000) } })
    bindListener()

    await container.resolve(ReconcileService).run()
    await container.resolve(ReconcileService).run()

    const test = await stored(created.id)
    expect(test).toMatchObject({ status: 'FAILED' })
    expect(test?.failures[0]).toMatchObject({ code: 'STAGE_TIMEOUT' })
    expect(await CreditLog.countDocuments({ type: 'plus' })).toBe(1)
    expect((await Account.findById(account._id))?.balance).toBe(100)
  })

  it('[AC3] practice history lists practice attempts only', async () => {
    const account = await createAccount(200)
    const userId = String(account._id)
    const created = await createMock(userId)
    await answerAll(userId, created.id)
    const questionId = harness.addQuestion(1)
    await attempts().submit(userId, { questionId, audioFileId: String(oid()) } as never)

    const history = await attempts().listPracticeHistory(userId, { page: 1, limit: 20 } as never)

    expect(history.data).toHaveLength(1)
    expect(history.data[0]).toMatchObject({ questionId })
  })

  it('[AC4] the question snapshot of an attempt does not change when the question is edited or hidden', async () => {
    const account = await createAccount(100)
    const userId = String(account._id)
    const { attempt, questionId } = await (async () => {
      const id = harness.addQuestion(1)
      const result = await attempts().submit(userId, { questionId: id, audioFileId: String(oid()) } as never)
      return { attempt: result.attempt, questionId: id }
    })()

    harness.catalog.set(questionId, { ...harness.catalog.get(questionId)!, content: 'Edited text?' })
    const first = await Attempt.findById(attempt.id).lean()
    harness.catalog.delete(questionId)
    const second = await Attempt.findById(attempt.id).lean()

    expect(first?.question.content).toBe(`Question ${questionId}?`)
    expect(second?.question.content).toBe(`Question ${questionId}?`)
    await expect(attempts().getDetails(userId, attempt.id)).resolves.toMatchObject({
      question: { content: `Question ${questionId}?` }
    })
  })

  it('[AC21] a hidden question answers 404 on the leaderboard', async () => {
    harness.catalog.clear()

    await expect(
      attempts().getTopAttemptsByQuestion(String(oid()), { page: 1, limit: 10 } as never)
    ).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe('mock test transitions', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
    harness.reset()
  })

  it('[AC8] allows each defined step and rejects a step from a state it is not allowed from', async () => {
    const repository = container.resolve(MockTestRepository)
    const account = await createAccount(100)
    const created = await createMock(String(account._id))

    expect(await repository.transition(created.id, 'COMPLETED')).toBeNull()
    expect(await repository.transition(created.id, 'IN_PROGRESS')).toMatchObject({ status: 'IN_PROGRESS' })
    expect(await repository.transition(created.id, 'PROCESSING')).toMatchObject({ status: 'PROCESSING' })
    expect(await repository.transition(created.id, 'IN_PROGRESS')).toBeNull()
    expect(await repository.transition(created.id, 'COMPLETED')).toMatchObject({ status: 'COMPLETED' })
    expect(await repository.transition(created.id, 'FAILED')).toBeNull()
  })

  it('[AC19] FAILED can be reached from every open state and has no way out', async () => {
    const repository = container.resolve(MockTestRepository)
    const account = await createAccount(300)

    for (const from of ['NOT_STARTED', 'IN_PROGRESS', 'PROCESSING'] as const) {
      const created = await createMock(String(account._id))
      await MockTest.updateOne({ _id: created.id }, { $set: { status: from } })
      expect(await repository.transition(created.id, 'FAILED'), from).toMatchObject({ status: 'FAILED' })
      for (const to of ['NOT_STARTED', 'IN_PROGRESS', 'PROCESSING', 'COMPLETED', 'FAILED'] as const) {
        expect(await repository.transition(created.id, to), `FAILED to ${to}`).toBeNull()
      }
    }
  })
})
