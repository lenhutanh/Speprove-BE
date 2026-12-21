import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { Account } from '~/modules/account/account.model'
import { AccountService } from '~/modules/account/account.service'
import { Group } from '~/modules/account/group/group.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { FREE_SIGNUP_BALANCE } from '~/modules/account/account.constants'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { MOCK_TEST_TYPE } from '~/modules/practice/mock-test/mock-test.constants'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { MockTestService } from '~/modules/practice/mock-test/mock-test.service'
import { RefundService } from '~/modules/practice/refund.service'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createAccount } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'

const fileId = String(oid())

const rowsOf = (userId: unknown) => CreditLog.find({ userId }).sort({ createdAt: 1 }).lean()

const submitPart2 = async (userId: string) => {
  const questionId = harness.addQuestion(2)
  const { attempt } = await container
    .resolve(AttemptService)
    .submit(userId, { questionId, audioFileId: fileId } as never)
  return { attempt, questionId }
}

const createMock = async (userId: string) => {
  const topicId = String(oid())
  harness.selection.topics = [{ id: topicId }]
  harness.selection.part1[topicId] = [0, 1, 2].map(() => ({ questionId: harness.addQuestion(1) }))
  return await container.resolve(MockTestService).create(userId, { type: MOCK_TEST_TYPE.MOCK_PART_1 } as never)
}

describe('ledger rows of the callers', () => {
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

  it('[AC12] signup gift: an account created with the free balance and one plus row, no reference', async () => {
    await Group.create({ name: GROUP_NAME.USER })

    const user = await container
      .resolve(AccountService)
      .create({ email: 'new@example.com', fullName: 'New Learner', password: 'x' })

    expect((await Account.findById(user.id))?.balance).toBe(FREE_SIGNUP_BALANCE)
    const rows = await rowsOf(user.id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      type: 'plus',
      amount: FREE_SIGNUP_BALANCE,
      description: 'Quà tặng thành viên mới',
      descriptionKey: 'credit_log.signup_gift',
      refType: 'manual',
      balanceBefore: 0,
      balanceAfter: FREE_SIGNUP_BALANCE
    })
    expect(rows[0].refId).toBeUndefined()
  })

  it('[AC12] practice charge: part 2 costs 20, one minus row that points to the attempt', async () => {
    const account = await createAccount(100)

    const { attempt, questionId } = await submitPart2(String(account._id))

    expect((await Account.findById(account._id))?.balance).toBe(80)
    const rows = await rowsOf(account._id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      type: 'minus',
      amount: 20,
      description: 'Luyện tập Speaking Part 2',
      descriptionKey: 'credit_log.practice_deduct',
      descriptionMetadata: { part: 2, questionId },
      refType: 'usage',
      balanceBefore: 100,
      balanceAfter: 80
    })
    expect(String(rows[0].refId)).toBe(attempt.id)
    expect(harness.jobs.score).toHaveLength(1)
  })

  it('[AC8] practice charge: too little credit answers 400, writes no row and creates no attempt', async () => {
    const account = await createAccount(10)

    await expect(submitPart2(String(account._id))).rejects.toMatchObject({ statusCode: 400 })

    expect((await Account.findById(account._id))?.balance).toBe(10)
    expect(await CreditLog.countDocuments({})).toBe(0)
    expect(await Attempt.countDocuments({})).toBe(0)
    expect(harness.jobs.score).toHaveLength(0)
  })

  it('[AC12] mock charge: part 1 costs 40, one minus row that points to the mock test', async () => {
    const account = await createAccount(100)

    const created = await createMock(String(account._id))

    expect((await Account.findById(account._id))?.balance).toBe(60)
    const rows = await rowsOf(account._id)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      type: 'minus',
      amount: 40,
      description: 'Thi thử Speaking: MOCK P1',
      descriptionKey: 'credit_log.session_deduct',
      descriptionMetadata: { type: 'mock_p1' },
      refType: 'usage',
      balanceBefore: 100,
      balanceAfter: 60
    })
    expect(String(rows[0].refId)).toBe(created.id)
  })

  it('[AC18, AC19, AC26] mock refund: the 40 points come back once, however many failures are reported', async () => {
    const account = await createAccount(100)
    const created = await createMock(String(account._id))
    const first = await container.resolve(AttemptService).submit(String(account._id), {
      questionId: created.items![0].questionId,
      audioFileId: fileId,
      mockTestId: created.id
    } as never)
    const refunds = container.resolve(RefundService)
    const failure = { stage: 'ASR', code: 'PROVIDER_UNAVAILABLE', message: 'down', at: new Date() }

    await refunds.failMockTestAttempt(first.attempt.id, failure)
    await refunds.failMockTestAttempt(first.attempt.id, failure)

    expect((await Account.findById(account._id))?.balance).toBe(100)
    const rows = await rowsOf(account._id)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({
      type: 'plus',
      amount: 40,
      description: 'Hoàn tiền thi thử Speaking: MOCK P1 (lỗi hệ thống)',
      descriptionKey: 'credit_log.session_refund',
      descriptionMetadata: { sessionId: created.id, type: 'mock_p1' },
      refType: 'refund',
      balanceBefore: 60,
      balanceAfter: 100
    })
    expect(String(rows[1].refId)).toBe(created.id)
    expect((await MockTest.findById(created.id))?.refundedAt).toBeTruthy()
  })

  it('[AC18, AC26] attempt refund: the 20 points come back once, however many failures are reported', async () => {
    const account = await createAccount(100)
    const { attempt } = await submitPart2(String(account._id))
    const refunds = container.resolve(RefundService)
    const failure = { stage: 'ASR', code: 'PROVIDER_UNAVAILABLE', message: 'down', at: new Date() }

    await refunds.failAttempt(attempt.id, failure)
    await refunds.failAttempt(attempt.id, failure)
    await Promise.all([refunds.failAttempt(attempt.id, failure), refunds.failAttempt(attempt.id, failure)])

    expect((await Account.findById(account._id))?.balance).toBe(100)
    const rows = await rowsOf(account._id)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({
      type: 'plus',
      amount: 20,
      description: 'Hoàn tiền luyện tập Speaking Part 2 (lỗi hệ thống)',
      descriptionKey: 'credit_log.practice_refund',
      descriptionMetadata: { attemptId: attempt.id, part: 2 },
      refType: 'refund',
      balanceBefore: 80,
      balanceAfter: 100
    })
    expect(String(rows[1].refId)).toBe(attempt.id)
  })
})
