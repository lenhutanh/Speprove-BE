import mongoose from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { Account } from '~/modules/account/account.model'
import { CREDIT_LOG_REF_TYPE, LEDGER_NOTE, PRICING_TYPE, WalletService } from '~/modules/billing/public'
import { PricingService } from '~/modules/billing/pricing/pricing.service'
import { PricingRule } from '~/modules/billing/pricing/pricing.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createAccount } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { seedPricing } from '../../support/pricing'
import { setupTestContainer } from '../../support/test-container'

const PRACTICE_1 = { type: PRICING_TYPE.PRACTICE, part: 1 }
const PRACTICE_2 = { type: PRICING_TYPE.PRACTICE, part: 2 }
const FULL_TEST = { type: PRICING_TYPE.MOCK, part: null }

const oid = () => new mongoose.Types.ObjectId().toString()
const usage = () => ({ refType: CREDIT_LOG_REF_TYPE.USAGE, refId: oid() })
const note = { description: 'Luyện tập Speaking Part 1', descriptionKey: 'credit_log.practice_deduct' }

describe('wallet', () => {
  let wallet: WalletService
  let pricing: PricingService

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    wallet = container.resolve(WalletService)
    pricing = container.resolve(PricingService)
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
  })

  describe('charge', () => {
    it('[AC8] lowers the balance and writes one ledger row with the balances', async () => {
      const account = await createAccount(100)
      const reference = usage()

      await wallet.charge({
        userId: String(account._id),
        pricing: PRACTICE_2,
        ...reference,
        ...note
      })

      expect((await Account.findById(account._id))?.balance).toBe(80)
      const rows = await CreditLog.find({ userId: account._id }).lean()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        type: 'minus',
        amount: 20,
        refType: 'usage',
        balanceBefore: 100,
        balanceAfter: 80,
        description: note.description
      })
      expect(String(rows[0].refId)).toBe(String(reference.refId))
    })

    it('[AC2] charges the current price of the rule', async () => {
      const account = await createAccount(100)
      await PricingRule.updateOne(PRACTICE_2, { points: 33 })

      await wallet.charge({ userId: String(account._id), pricing: PRACTICE_2, ...usage(), ...note })

      expect((await Account.findById(account._id))?.balance).toBe(67)
      expect((await CreditLog.findOne({ userId: account._id }).lean())?.amount).toBe(33)
    })

    it('[AC3] a price change between two charges changes only the second one', async () => {
      const account = await createAccount(100)
      const userId = String(account._id)
      const rule = (await pricing.getList()).find((item) => item.type === 'PRACTICE' && item.part === 2)!

      await wallet.charge({ userId, pricing: PRACTICE_2, ...usage(), ...note })
      await pricing.update(rule.id, 30)
      await wallet.charge({ userId, pricing: PRACTICE_2, ...usage(), ...note })

      const rows = await CreditLog.find({ userId }).sort({ createdAt: 1 }).lean()
      expect(rows.map((row) => row.amount)).toEqual([20, 30])
      expect((await Account.findById(account._id))?.balance).toBe(50)
    })

    it('[AC2] with no rule the charge fails with a server error, charges nothing and writes no ledger row', async () => {
      const account = await createAccount(100)
      await PricingRule.deleteMany(PRACTICE_2)

      await expect(
        wallet.charge({ userId: String(account._id), pricing: PRACTICE_2, ...usage(), ...note })
      ).rejects.toMatchObject({ statusCode: 500 })

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(0)
    })

    it('[AC8] answers 400 INSUFFICIENT_BALANCE, changes nothing and writes nothing when the balance is too low', async () => {
      const account = await createAccount(10)

      await expect(
        wallet.charge({ userId: String(account._id), pricing: PRACTICE_2, ...usage(), ...note })
      ).rejects.toMatchObject({ statusCode: 400, code: 'BUS_003' })

      expect((await Account.findById(account._id))?.balance).toBe(10)
      expect(await CreditLog.countDocuments({})).toBe(0)
    })

    it('[AC8] 100 parallel charges never make the balance negative and each charge has its row', async () => {
      const balance = 50
      const account = await createAccount(balance)
      const userId = String(account._id)

      const results = await Promise.allSettled(
        Array.from({ length: 100 }, () => wallet.charge({ userId, pricing: PRACTICE_1, ...usage(), ...note }))
      )

      const charged = results.filter((r) => r.status === 'fulfilled').length
      expect(charged).toBe(balance / 5)
      expect(
        results.filter((r) => r.status === 'rejected' && (r.reason as { statusCode?: number }).statusCode === 400)
      ).toHaveLength(100 - charged)
      expect((await Account.findById(account._id))?.balance).toBe(0)
      expect(await CreditLog.countDocuments({ userId: account._id })).toBe(charged)
    })

    it('[AC8] a charge and its row are one transaction: when the caller fails afterwards, both are undone', async () => {
      const account = await createAccount(100)
      const transactionRunner = container.resolve<ITransactionRunner>(TOKENS.ITransactionRunner)

      await expect(
        transactionRunner.run(async () => {
          await wallet.charge({
            userId: String(account._id),
            pricing: FULL_TEST,
            ...usage(),
            ...note
          })
          throw new Error('the next step of the caller fails')
        })
      ).rejects.toThrow('the next step')

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(0)
    })
  })

  describe('grant, refund and balance', () => {
    it('[AC9] grant adds credit with its row, with or without a reference', async () => {
      const account = await createAccount(0)
      const userId = String(account._id)
      const paymentId = oid()

      await wallet.grant({
        userId,
        points: 50,
        refType: CREDIT_LOG_REF_TYPE.MANUAL,
        description: 'gift',
        descriptionKey: 'credit_log.signup_gift'
      })
      await wallet.grant({
        userId,
        points: 100,
        refType: CREDIT_LOG_REF_TYPE.PAYMENT,
        refId: paymentId,
        description: 'top up'
      })

      expect((await Account.findById(account._id))?.balance).toBe(150)
      const rows = await CreditLog.find({ userId }).sort({ createdAt: 1 }).lean()
      expect(rows.map((r) => [r.type, r.amount, r.refType, r.balanceBefore, r.balanceAfter])).toEqual([
        ['plus', 50, 'manual', 0, 50],
        ['plus', 100, 'payment', 50, 150]
      ])
      expect(rows[0].refId).toBeUndefined()
      expect(String(rows[1].refId)).toBe(String(paymentId))
    })

    it('[learning-path AC44] a reward is one ledger row for its step or test, and a second one is refused', async () => {
      const account = await createAccount(0)
      const reward = {
        userId: String(account._id),
        points: 20,
        refType: CREDIT_LOG_REF_TYPE.REWARD,
        refId: String(oid()),
        ...LEDGER_NOTE.stepReward(1)
      }

      await wallet.grant(reward)
      await expect(wallet.grant(reward)).rejects.toMatchObject({ code: 11000 })

      expect((await Account.findById(account._id))?.balance).toBe(20)
      expect(await CreditLog.find({ refType: 'reward' }).lean()).toMatchObject([
        { type: 'plus', amount: 20, descriptionKey: 'credit_log.step_reward', descriptionMetadata: { step: 1 } }
      ])
    })

    it('[AC9] refund gives back the amount that was charged, even when the price changed since', async () => {
      const account = await createAccount(100)
      const userId = String(account._id)
      const reference = usage()
      await wallet.charge({ userId, pricing: PRACTICE_2, ...reference, ...note })
      await PricingRule.updateOne(PRACTICE_2, { points: 45 })

      await wallet.refund({
        userId,
        refId: reference.refId,
        description: 'refund'
      })

      const rows = await CreditLog.find({ userId }).sort({ createdAt: 1 }).lean()
      expect(rows[1]).toMatchObject({
        type: 'plus',
        amount: 20,
        refType: 'refund',
        balanceBefore: 80,
        balanceAfter: 100
      })
      expect(String(rows[1].refId)).toBe(String(reference.refId))
    })

    it('[AC9] refund with no charge row gives back nothing', async () => {
      const account = await createAccount(80)

      await wallet.refund({ userId: String(account._id), refId: oid(), description: 'refund' })

      expect((await Account.findById(account._id))?.balance).toBe(80)
      expect(await CreditLog.findOne({ userId: account._id }).lean()).toMatchObject({ amount: 0, refType: 'refund' })
    })

    it('[AC13] a second refund of the same charge is refused and changes nothing', async () => {
      const account = await createAccount(100)
      const userId = String(account._id)
      const reference = usage()
      await wallet.charge({ userId, pricing: PRACTICE_2, ...reference, ...note })
      await wallet.refund({ userId, refId: reference.refId, description: 'refund' })

      await expect(wallet.refund({ userId, refId: reference.refId, description: 'refund' })).rejects.toMatchObject({
        code: 11000
      })

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({ refType: 'refund' })).toBe(1)
    })

    it('[AC13] a second charge for the same object is refused and the balance is not lowered twice', async () => {
      const account = await createAccount(100)
      const userId = String(account._id)
      const reference = usage()
      await wallet.charge({ userId, pricing: PRACTICE_1, ...reference, ...note })

      await expect(wallet.charge({ userId, pricing: PRACTICE_1, ...reference, ...note })).rejects.toMatchObject({
        code: 11000
      })

      expect((await Account.findById(account._id))?.balance).toBe(95)
    })

    it('[AC13] rows without a reference, like the signup gift, are not limited', async () => {
      const account = await createAccount(0)
      const userId = String(account._id)

      await wallet.grant({ userId, points: 1, refType: CREDIT_LOG_REF_TYPE.MANUAL, description: 'gift' })
      await wallet.grant({ userId, points: 1, refType: CREDIT_LOG_REF_TYPE.MANUAL, description: 'gift' })

      expect(await CreditLog.countDocuments({ userId })).toBe(2)
    })
  })
})
