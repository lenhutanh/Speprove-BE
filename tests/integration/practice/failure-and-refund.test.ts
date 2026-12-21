import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Account } from '~/modules/account/account.model'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { ReconcileService } from '~/modules/practice/reconcile.service'
import { Notifier } from '~/modules/practice/notifier.service'
import { PracticeListener } from '~/modules/practice/practice-listener.service'
import { WalletService } from '~/modules/billing/public'
import { RefundService } from '~/modules/practice/refund.service'
import { createAccount } from '../billing/billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import { bindListener, harness, oid, registerPracticeFakes, runLastJob } from '../../support/practice-harness'

const MINUTE = 60_000

const attempts = () => container.resolve(AttemptService)
const balanceOf = async (userId: unknown) => (await Account.findById(userId))?.balance
const plusRows = (userId: unknown) => CreditLog.countDocuments({ userId, type: 'plus' })
const stored = (attemptId: string) => Attempt.findById(attemptId).lean()

const submit = async (userId: unknown, key?: string) => {
  const questionId = harness.addQuestion(1)
  return await attempts().submit(String(userId), { questionId, audioFileId: String(oid()) } as never, key)
}

const failJudge = async (userId: unknown) => {
  const { attempt } = await submit(userId)
  harness.behavior.llmRaw = 'not json'
  await runLastJob()
  return attempt.id
}

const age = (attemptId: string, ms: number) =>
  Attempt.collection.updateOne(
    { _id: new Attempt.base.Types.ObjectId(attemptId) },
    { $set: { updatedAt: new Date(Date.now() - ms) } }
  )

describe('failure and refund', () => {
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

  it('[AC17, AC18] a final failure is refunded in the same step and the attempt cannot leave FAILED', async () => {
    const account = await createAccount(100)

    const attemptId = await failJudge(account._id)

    const failed = await stored(attemptId)
    expect(failed).toMatchObject({ status: 'FAILED', failure: { stage: 'JUDGE', code: 'OUTPUT_INVALID' } })
    expect(failed?.refundedAt).toBeTruthy()
    expect(await balanceOf(account._id)).toBe(100)
    expect(await plusRows(account._id)).toBe(1)
    expect(harness.notifications.refunded).toEqual([
      { userId: String(account._id), refType: 'attempt', refId: attemptId }
    ])
    expect([harness.calls.stt, harness.calls.pronunciation, harness.calls.llm]).toEqual([1, 1, 2])
  })

  it('[AC17, AC20a] a result that arrives after the failure changes nothing and shows no score', async () => {
    const account = await createAccount(100)
    const attemptId = await failJudge(account._id)

    await container.resolve(PracticeListener).onCompleted({
      attemptId,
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

    const after = await stored(attemptId)
    expect(after).toMatchObject({ status: 'FAILED' })
    expect(after?.summary).toBeNull()
    const detail = await attempts().getDetails(String(account._id), attemptId)
    expect(detail).not.toHaveProperty('evaluation')
    expect(detail).not.toHaveProperty('transcript')
    expect(detail).not.toHaveProperty('wordAssessments')
    expect(detail.failure?.code).toBe('OUTPUT_INVALID')
  })

  it('[AC18, AC26] two failures reported at the same time give one refund and one balance change', async () => {
    const account = await createAccount(100)
    const { attempt } = await submit(account._id)
    const failure = { stage: 'ASR', code: 'PROVIDER_UNAVAILABLE', message: 'down', at: new Date() }
    const refunds = container.resolve(RefundService)

    const results = await Promise.all([
      refunds.failAttempt(attempt.id, failure),
      refunds.failAttempt(attempt.id, failure),
      refunds.failAttempt(attempt.id, failure)
    ])

    expect(results.filter(Boolean)).toHaveLength(1)
    expect(await plusRows(account._id)).toBe(1)
    expect(await balanceOf(account._id)).toBe(100)
    expect(harness.notifications.refunded).toHaveLength(1)
  })

  it('[AC18] a wallet error rolls the status back: the attempt is never FAILED without its refund', async () => {
    const account = await createAccount(100)
    const { attempt } = await submit(account._id)
    const wallet = container.resolve(WalletService)
    const spy = vi.spyOn(wallet, 'refund').mockRejectedValue(new Error('wallet down'))
    const failure = { stage: 'ASR', code: 'PROVIDER_UNAVAILABLE', message: 'down', at: new Date() }

    await expect(container.resolve(RefundService).failAttempt(attempt.id, failure)).rejects.toThrow('wallet down')

    spy.mockRestore()
    expect(await stored(attempt.id)).toMatchObject({ status: 'PENDING', refundedAt: null })
    expect(await plusRows(account._id)).toBe(0)
    expect(await balanceOf(account._id)).toBeLessThan(100)
  })

  it('[AC18] a notification that fails does not undo the refund', async () => {
    const account = await createAccount(100)
    const { attempt } = await submit(account._id)
    const spy = vi.spyOn(container.resolve(Notifier), 'refunded').mockRejectedValue(new Error('mail down'))
    const failure = { stage: 'ASR', code: 'PROVIDER_UNAVAILABLE', message: 'down', at: new Date() }

    const failed = await container.resolve(RefundService).failAttempt(attempt.id, failure)

    spy.mockRestore()
    expect(failed).not.toBeNull()
    expect(await balanceOf(account._id)).toBe(100)
    expect((await stored(attempt.id))?.refundedAt).toBeTruthy()
  })

  it('[AC13] a repeated Idempotency-Key returns the first attempt and charges and queues once', async () => {
    const account = await createAccount(100)

    const first = await submit(account._id, 'key-1')
    const again = await attempts().submit(
      String(account._id),
      {
        questionId: first.attempt.questionId,
        audioFileId: first.attempt.audioFileId
      } as never,
      'key-1'
    )

    expect(again.created).toBe(false)
    expect(again.attempt.id).toBe(first.attempt.id)
    expect(await Attempt.countDocuments({})).toBe(1)
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'minus' })).toBe(1)
    expect(harness.jobs.score).toHaveLength(1)

    const other = await createAccount(100, String(oid()))
    expect((await submit(other._id, 'key-1')).created).toBe(true)
  })

  it('[AC13] a submit that races with the same key charges once', async () => {
    const account = await createAccount(100)
    const questionId = harness.addQuestion(1)
    const body = { questionId, audioFileId: String(oid()) } as never

    const results = await Promise.allSettled([
      attempts().submit(String(account._id), body, 'race'),
      attempts().submit(String(account._id), body, 'race')
    ])

    expect(results.every((result) => result.status === 'fulfilled')).toBe(true)
    expect(await Attempt.countDocuments({})).toBe(1)
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'minus' })).toBe(1)
  })

  it('[AC14] a queue error after the commit keeps the attempt PENDING and charged', async () => {
    const account = await createAccount(100)
    harness.behavior.enqueueError = new Error('redis is down')

    const { attempt } = await submit(account._id)

    expect((await stored(attempt.id))?.status).toBe('PENDING')
    expect(await CreditLog.countDocuments({ userId: account._id, type: 'minus' })).toBe(1)
  })

  describe('reconciler', () => {
    const reconcile = () => container.resolve(ReconcileService).run()

    it('[AC14] re-queues a lost job, and after the last try fails it as JOB_LOST and refunds', async () => {
      const account = await createAccount(100)
      harness.behavior.enqueueError = new Error('redis is down')
      const { attempt } = await submit(account._id)
      harness.behavior.enqueueError = null

      await age(attempt.id, 6 * MINUTE)
      await reconcile()
      expect(harness.jobs.score).toHaveLength(1)
      expect((await stored(attempt.id))?.reconcileTries).toBe(1)

      await age(attempt.id, 6 * MINUTE)
      await reconcile()
      expect(harness.jobs.score).toHaveLength(2)

      await age(attempt.id, 6 * MINUTE)
      await reconcile()
      const failed = await stored(attempt.id)
      expect(failed).toMatchObject({ status: 'FAILED', failure: { stage: 'SUBMIT', code: 'JOB_LOST' } })
      expect(failed?.refundedAt).toBeTruthy()
      expect(await balanceOf(account._id)).toBe(100)
      await reconcile()
      expect(await plusRows(account._id)).toBe(1)
    })

    it('[AC18, AC20] a failure whose transaction broke leaves the attempt SCORING, and the reconciler fails and refunds it later', async () => {
      const account = await createAccount(100)
      const { attempt } = await submit(account._id)
      await Attempt.updateOne({ _id: attempt.id }, { $set: { status: 'SCORING' } })
      const spy = vi.spyOn(container.resolve(WalletService), 'refund').mockRejectedValue(new Error('wallet down'))
      const failure = { stage: 'JUDGE', code: 'OUTPUT_INVALID', message: 'bad', at: new Date() }

      await expect(
        container.resolve(PracticeListener).onFailed({ attemptId: attempt.id, failure } as never)
      ).rejects.toThrow('wallet down')
      spy.mockRestore()
      expect(await stored(attempt.id)).toMatchObject({ status: 'SCORING', refundedAt: null })
      expect(await plusRows(account._id)).toBe(0)

      await age(attempt.id, 16 * MINUTE)
      await reconcile()

      const failed = await stored(attempt.id)
      expect(failed).toMatchObject({ status: 'FAILED' })
      expect(failed?.refundedAt).toBeTruthy()
      expect(await plusRows(account._id)).toBe(1)
      expect(await balanceOf(account._id)).toBe(100)
    })

    it('[AC14] leaves a recent PENDING attempt alone', async () => {
      const account = await createAccount(100)
      const { attempt } = await submit(account._id)

      await reconcile()

      expect(harness.jobs.score).toHaveLength(1)
      expect((await stored(attempt.id))?.reconcileTries).toBe(0)
    })

    it('[AC20] fails an attempt stuck in SCORING as STAGE_TIMEOUT and refunds it in the same step', async () => {
      const account = await createAccount(100)
      const { attempt } = await submit(account._id)
      await Attempt.updateOne({ _id: attempt.id }, { $set: { status: 'SCORING' } })
      await AttemptAnalysis.updateOne(
        { attemptId: attempt.id },
        {
          $set: {
            stages: [
              { name: 'ASR', status: 'DONE', tries: 1 },
              { name: 'PRONUNCIATION', status: 'RUNNING', tries: 1 },
              { name: 'JUDGE', status: 'PENDING', tries: 0 }
            ]
          }
        },
        { upsert: true }
      )
      await age(attempt.id, 16 * MINUTE)

      await reconcile()

      const failed = await stored(attempt.id)
      expect(failed).toMatchObject({ status: 'FAILED', failure: { stage: 'PRONUNCIATION', code: 'STAGE_TIMEOUT' } })
      expect(failed?.refundedAt).toBeTruthy()
      expect(await plusRows(account._id)).toBe(1)
      expect(await balanceOf(account._id)).toBe(100)
    })
  })
})
