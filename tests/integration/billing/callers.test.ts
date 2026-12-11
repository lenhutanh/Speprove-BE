import mongoose from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { toEntity } from '~/core/persistence/entity.util'
import { SpeakingAnalysisService } from '~/modules/assessment/speaking-analysis.service'
import { Account } from '~/modules/account/account.model'
import { AccountService } from '~/modules/account/account.service'
import { Group } from '~/modules/account/group/group.model'
import { GROUP_NAME } from '~/modules/account/group/group.constants'
import { FREE_SIGNUP_BALANCE } from '~/modules/account/account.constants'
import { ForecastQuestionService } from '~/modules/content/forecast-question/forecast-question.service'
import { ForecastService } from '~/modules/content/forecast/forecast.service'
import { ForecastTopicService } from '~/modules/content/forecast-topic/forecast-topic.service'
import { VoiceService } from '~/modules/content/voice/voice.service'
import { FileService } from '~/modules/file/file.service'
import { Attempt } from '~/modules/practice/attempt/attempt.model'
import { AttemptService } from '~/modules/practice/attempt/attempt.service'
import { SpeakingProducer } from '~/modules/practice/jobs/speaking.producer'
import {
  MAX_RETRY,
  SESSION_STATUS,
  SPEAKING_SESSION_MODE,
  SPEAKING_SESSION_TYPE
} from '~/modules/practice/mock-test/speaking-session.constants'
import { SpeakingSession } from '~/modules/practice/mock-test/speaking-session.model'
import { SpeakingSessionService } from '~/modules/practice/mock-test/speaking-session.service'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createAccount } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

const oid = () => new mongoose.Types.ObjectId()
const questionId = String(oid())
const fileId = String(oid())
const calls = { transcribe: 0 }

const rowsOf = (userId: unknown) => CreditLog.find({ userId }).sort({ createdAt: 1 }).lean()

describe('ledger rows of the callers (current behavior)', () => {
  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(VoiceService, {
      getDefault: async () => ({ id: String(oid()) }),
      getRandomVoice: async () => ({ id: String(oid()) }),
      findActiveById: async () => ({ id: String(oid()) })
    } as never)
    container.registerInstance(ForecastService, {
      getCurrentActiveForecast: async () => ({ id: String(oid()) })
    } as never)
    container.registerInstance(ForecastTopicService, { getRandomTopics: async () => [{ id: String(oid()) }] } as never)
    container.registerInstance(ForecastQuestionService, {
      getDetails: async () => ({ id: questionId, part: 2, content: 'Describe a place', bulletPoints: [] }),
      getRandomPart1Questions: async () => [{ id: String(oid()) }]
    } as never)
    container.registerInstance(FileService, {
      findById: async (id: string) => ({
        ownerId: currentUser,
        url: `https://files/${id}`,
        aiAudioUrl: `https://files/ai-${id}`
      })
    } as never)
    container.registerInstance(SpeakingProducer, {
      transcribe: async () => {
        calls.transcribe++
      }
    } as never)
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  let currentUser = ''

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
    currentUser = String(account._id)

    const result = await container.resolve(AttemptService).createNew(currentUser, {
      mode: SPEAKING_SESSION_MODE.PRACTICE,
      forecastQuestionId: questionId,
      audioFileId: fileId
    } as never)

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
    expect(String(rows[0].refId)).toBe(String((result as { id: string }).id))
    expect(calls.transcribe).toBeGreaterThan(0)
  })

  it('[AC8] practice charge: too little credit answers 400, writes no row and creates no attempt', async () => {
    const account = await createAccount(10)
    currentUser = String(account._id)

    await expect(
      container.resolve(AttemptService).createNew(currentUser, {
        mode: SPEAKING_SESSION_MODE.PRACTICE,
        forecastQuestionId: questionId,
        audioFileId: fileId
      } as never)
    ).rejects.toMatchObject({ statusCode: 400 })

    expect((await Account.findById(account._id))?.balance).toBe(10)
    expect(await CreditLog.countDocuments({})).toBe(0)
    expect(await Attempt.countDocuments({})).toBe(0)
  })

  it('[AC12] mock charge: part 1 costs 40, one minus row that points to the session', async () => {
    const account = await createAccount(100)

    const created = await container
      .resolve(SpeakingSessionService)
      .createNew(String(account._id), { type: SPEAKING_SESSION_TYPE.MOCK_PART_1 } as never)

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
    expect(String(rows[0].refId)).toBe(String((created as { id: string }).id))
  })

  it('[AC9, AC12] mock refund: a failed session that used its retries gets back the 40 points once', async () => {
    const account = await createAccount(100)
    const service = container.resolve(SpeakingSessionService)
    const created = (await service.createNew(String(account._id), {
      type: SPEAKING_SESSION_TYPE.MOCK_PART_1
    } as never)) as { id: string }
    await SpeakingSession.updateOne({ _id: created.id }, { status: SESSION_STATUS.FAILED, retryCount: MAX_RETRY })

    await service.checkAndRefund(created.id)
    await service.checkAndRefund(created.id)
    await Promise.all([service.checkAndRefund(created.id), service.checkAndRefund(created.id)])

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
  })

  it('[AC9] mock refund: a session that is not failed, or still has retries, is not refunded', async () => {
    const account = await createAccount(100)
    const service = container.resolve(SpeakingSessionService)
    const created = (await service.createNew(String(account._id), {
      type: SPEAKING_SESSION_TYPE.MOCK_PART_1
    } as never)) as { id: string }

    await service.checkAndRefund(created.id)
    await SpeakingSession.updateOne({ _id: created.id }, { status: SESSION_STATUS.FAILED, retryCount: 0 })
    await service.checkAndRefund(created.id)

    expect((await Account.findById(account._id))?.balance).toBe(60)
    expect(await CreditLog.countDocuments({ type: 'plus' })).toBe(0)
  })

  it('[AC9, AC12] attempt refund: a practice attempt that failed after its retries gets back the 20 points once', async () => {
    const account = await createAccount(100)
    currentUser = String(account._id)
    const created = (await container.resolve(AttemptService).createNew(currentUser, {
      mode: SPEAKING_SESSION_MODE.PRACTICE,
      forecastQuestionId: questionId,
      audioFileId: fileId
    } as never)) as { id: string }
    const attempt = toEntity(await Attempt.findById(created.id).lean())
    const analysis = container.resolve(SpeakingAnalysisService) as unknown as {
      refundAttempt: (a: unknown) => Promise<void>
    }

    await analysis.refundAttempt(attempt)
    await analysis.refundAttempt(attempt)
    await Promise.all([analysis.refundAttempt(attempt), analysis.refundAttempt(attempt)])

    expect((await Account.findById(account._id))?.balance).toBe(100)
    const rows = await rowsOf(account._id)
    expect(rows).toHaveLength(2)
    expect(rows[1]).toMatchObject({
      type: 'plus',
      amount: 20,
      description: 'Hoàn tiền luyện tập Speaking Part 2 (lỗi hệ thống)',
      descriptionKey: 'credit_log.practice_refund',
      descriptionMetadata: { attemptId: created.id, part: 2 },
      refType: 'refund',
      balanceBefore: 80,
      balanceAfter: 100
    })
    expect(String(rows[1].refId)).toBe(created.id)
  })

  it('[AC9] attempt refund: a failed mock attempt is only marked, it was paid by its session and gets no row', async () => {
    const account = await createAccount(100)
    const attempt = await Attempt.create({
      userId: account._id,
      mode: SPEAKING_SESSION_MODE.MOCK,
      audioFileId: oid(),
      forecastQuestionId: oid(),
      part: 1,
      order: 0
    })
    const analysis = container.resolve(SpeakingAnalysisService) as unknown as {
      refundAttempt: (a: unknown) => Promise<void>
    }

    await analysis.refundAttempt(toEntity(attempt.toObject()))

    expect((await Account.findById(account._id))?.balance).toBe(100)
    expect(await rowsOf(account._id)).toHaveLength(0)
    expect((await Attempt.findById(attempt._id))?.refundedAt).toBeTruthy()
  })
})
