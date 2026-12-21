import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { logger } from '~/core/logging/logger'
import { createApp } from '~/main/app'
import { Account } from '~/modules/account/account.model'
import { BILLING_TOKENS } from '~/modules/billing/billing.constants'
import {
  PAYMENT_EVENT,
  PAYMENT_STATUS,
  PROVIDER_PAYMENT_STATUS,
  SETTLE_RESULT,
  SETTLE_SOURCE
} from '~/modules/billing/payment/payment.constants'
import { CREDIT_PACKAGE_STATUS } from '~/modules/billing/package/credit-package.constants'
import { Payment } from '~/modules/billing/payment/payment.model'
import { PaymentService } from '~/modules/billing/payment/payment.service'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { createAccount, createPackage, createPayment, OTHER_ID, USER_ID } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { PAID, provider, fakeProvider, socket, UNKNOWN_ACCOUNT_ID, WEBHOOK_URL, remote } from './payment.fixtures'

describe('payment settle', () => {
  let app: ReturnType<typeof createApp>
  let payments: PaymentService

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(BILLING_TOKENS.IPaymentProvider, fakeProvider)
    container.registerInstance(SocketService, socket as never)
    await startMongo()
    app = createApp()
    payments = container.resolve(PaymentService)
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    provider.linkParams = []
    provider.remote = PAID
    provider.remoteError = undefined
    provider.verifyError = undefined
    provider.webhookOrderCode = 0
    socket.emit.mockClear()
  })

  describe('POST /payment/webhook/payos', () => {
    const webhook = () => request(app).post(WEBHOOK_URL).send({})

    it('[AC12] credits the points stored in the payment when its package was paused and repriced meanwhile', async () => {
      const account = await createAccount(0)
      const pkg = await createPackage({ amount: 50000, points: 100 })
      const payment = await createPayment(account._id, 1700000000011, {
        packageId: pkg._id,
        points: 100,
        amount: 50000
      })
      await pkg.updateOne({ status: CREDIT_PACKAGE_STATUS.INACTIVE, amount: 90000, bonusPercent: 50, points: 750 })
      provider.webhookOrderCode = 1700000000011

      const res = await webhook()

      expect(res.status).toBe(200)
      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.SUCCESS)
    })

    it('[AC1, AC2] credits the points, marks the payment paid with its bank reference and writes one ledger row', async () => {
      const account = await createAccount(5)
      const payment = await createPayment(account._id, 1700000000010, { points: 100, amount: 50000 })
      provider.webhookOrderCode = 1700000000010

      const res = await webhook()

      expect(res.status).toBe(200)
      expect((await Account.findById(account._id))?.balance).toBe(105)
      const stored = await Payment.findById(payment._id)
      expect(stored?.status).toBe(PAYMENT_STATUS.SUCCESS)
      expect(stored?.paidAt).toBeTruthy()
      expect(stored?.bankReferences).toEqual(['bank-1700000000010'])
      const rows = await CreditLog.find({ userId: account._id }).lean()
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({
        type: 'plus',
        amount: 100,
        description: 'Nạp 100 điểm',
        descriptionKey: 'credit_log.payment_success',
        refType: 'payment',
        balanceBefore: 5,
        balanceAfter: 105
      })
      expect(String(rows[0].refId)).toBe(String(payment._id))
      expect(rows[0].descriptionMetadata).toMatchObject({ points: 100, amount: 50000, method: 'bank_transfer' })
    })

    it('[AC2] credits once when the same webhook arrives again', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000011)
      provider.webhookOrderCode = 1700000000011

      await Promise.all([webhook(), webhook()])
      await webhook()

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC2] credits nothing while PayOS reports less money than the order', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000012)
      provider.webhookOrderCode = 1700000000012
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PAID, 1)

      const res = await webhook()

      expect(res.status).toBe(200)
      expect((await Account.findById(account._id))?.balance).toBe(0)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })

    it('[AC1] answers 200 for an unknown order', async () => {
      provider.webhookOrderCode = 1700000000099
      expect((await webhook()).status).toBe(200)
    })

    it('[AC1] answers 400 for a bad signature', async () => {
      provider.verifyError = new AppError(ERROR_CODES.BAD_REQUEST, 'Invalid webhook payload')
      expect((await webhook()).status).toBe(400)
    })

    it('[AC1] answers 500 when settle fails with an unexpected error and leaves the payment pending', async () => {
      const payment = await createPayment(USER_ID, 1700000000013)
      provider.webhookOrderCode = 1700000000013
      provider.remoteError = new Error('unexpected')

      const res = await webhook()

      expect(res.status).toBe(500)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })

    it('[AC1] leaves the payment pending and writes nothing when the credit fails', async () => {
      const payment = await createPayment(UNKNOWN_ACCOUNT_ID, 1700000000019)
      provider.webhookOrderCode = 1700000000019

      const res = await webhook()

      expect(res.status).toBe(404)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
      expect(await CreditLog.countDocuments({})).toBe(0)
    })

    it('[AC1] answers the status of the provider when PayOS cannot be asked and changes nothing', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000015)
      provider.webhookOrderCode = 1700000000015
      provider.remoteError = new AppError(ERROR_CODES.SERVICE_TIMEOUT, 'PayOS did not answer in time')

      const res = await webhook()

      expect(res.status).toBe(504)
      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
      expect((await Account.findById(account._id))?.balance).toBe(0)
    })

    it('[AC3] credits a payment that was closed as expired or canceled before the money arrived', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000014, { status: PAYMENT_STATUS.EXPIRED })
      await createPayment(account._id, 1700000000016, { status: PAYMENT_STATUS.CANCELED })
      provider.webhookOrderCode = 1700000000014
      await webhook()
      provider.webhookOrderCode = 1700000000016
      await webhook()

      expect((await Account.findById(account._id))?.balance).toBe(200)
      expect(await Payment.countDocuments({ status: PAYMENT_STATUS.SUCCESS })).toBe(2)
    })

    it('[AC2] closes a pending payment as canceled or expired when PayOS says so, and never credits it', async () => {
      const account = await createAccount(0)
      const canceled = await createPayment(account._id, 1700000000017)
      const expired = await createPayment(account._id, 1700000000018)

      provider.remote = remote(PROVIDER_PAYMENT_STATUS.CANCELED, 0)
      provider.webhookOrderCode = 1700000000017
      await webhook()
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.EXPIRED, 0)
      provider.webhookOrderCode = 1700000000018
      await webhook()

      expect((await Payment.findById(canceled._id))?.status).toBe(PAYMENT_STATUS.CANCELED)
      expect((await Payment.findById(expired._id))?.status).toBe(PAYMENT_STATUS.EXPIRED)
      expect((await Account.findById(account._id))?.balance).toBe(0)
    })
  })

  describe('settle', () => {
    it('[AC2] 20 parallel settles of one payment credit once', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000030)

      const results = await Promise.all(
        Array.from({ length: 20 }, () => payments.settle(1700000000030, SETTLE_SOURCE.WEBHOOK))
      )

      expect(results.filter((result) => result === SETTLE_RESULT.SETTLED)).toHaveLength(1)
      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC2, AC3] a webhook and the job at the same time credit once', async () => {
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000031)

      await Promise.all([
        payments.settle(1700000000031, SETTLE_SOURCE.WEBHOOK),
        payments.settle(1700000000031, SETTLE_SOURCE.JOB)
      ])

      expect((await Account.findById(account._id))?.balance).toBe(100)
      expect(await CreditLog.countDocuments({})).toBe(1)
    })

    it('[AC2] rolls back the status when the credit fails, so the next settle can credit', async () => {
      const payment = await createPayment(UNKNOWN_ACCOUNT_ID, 1700000000032)

      await expect(payments.settle(1700000000032, SETTLE_SOURCE.JOB)).rejects.toBeTruthy()

      expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.PENDING)
    })

    it('[AC13] refuses a second payment that carries the same bank reference', async () => {
      await createPayment(USER_ID, 1700000000033, { bankReferences: ['same'] })

      await expect(createPayment(OTHER_ID, 1700000000034, { bankReferences: ['same'] })).rejects.toMatchObject({
        code: 11000
      })
    })

    it('[AC13] refuses a second pending payment of the same user, package and method', async () => {
      const pkg = await createPackage()
      await createPayment(USER_ID, 1700000000035, { packageId: pkg._id })

      await expect(createPayment(USER_ID, 1700000000036, { packageId: pkg._id })).rejects.toMatchObject({ code: 11000 })
    })
  })

  describe('socket', () => {
    it('[AC15] tells the user once, after the commit, when a payment is credited', async () => {
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000040)

      await Promise.all([
        payments.settle(1700000000040, SETTLE_SOURCE.WEBHOOK),
        payments.settle(1700000000040, SETTLE_SOURCE.JOB)
      ])

      expect(socket.emit).toHaveBeenCalledTimes(2)
      expect(socket.emit).toHaveBeenCalledWith(String(account._id), PAYMENT_EVENT.UPDATED, {
        paymentId: String(payment._id),
        status: PAYMENT_STATUS.SUCCESS
      })
      expect(socket.emit).toHaveBeenCalledWith(
        String(account._id),
        'notification:new',
        expect.objectContaining({ refId: String(payment._id) })
      )
    })

    it('[AC15] tells nothing when the credit fails and when PayOS reports no change', async () => {
      await createPayment(UNKNOWN_ACCOUNT_ID, 1700000000041)
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000042)
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)

      await payments.settle(1700000000041, SETTLE_SOURCE.JOB).catch(() => undefined)
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)
      await payments.settle(1700000000042, SETTLE_SOURCE.JOB)

      expect(socket.emit).not.toHaveBeenCalled()
    })
  })

  describe('logs', () => {
    it('[AC4] writes the line of a settled payment with its fields and no personal data', async () => {
      const info = vi.spyOn(logger, 'info')
      const account = await createAccount(0)
      const payment = await createPayment(account._id, 1700000000050)

      await payments.settle(1700000000050, SETTLE_SOURCE.JOB)

      expect(info).toHaveBeenCalledWith('[Payment] status changed', {
        orderCode: 1700000000050,
        paymentId: String(payment._id),
        from: PAYMENT_STATUS.PENDING,
        to: PAYMENT_STATUS.SUCCESS,
        source: SETTLE_SOURCE.JOB
      })
    })

    it('[AC4] warns when PayOS reports less money than the order', async () => {
      const warn = vi.spyOn(logger, 'warn')
      const account = await createAccount(0)
      await createPayment(account._id, 1700000000051)
      provider.remote = remote(PROVIDER_PAYMENT_STATUS.PAID, 10)

      await payments.settle(1700000000051, SETTLE_SOURCE.JOB)

      expect(warn).toHaveBeenCalledWith('[Payment] amount not covered', {
        orderCode: 1700000000051,
        amount: 50000,
        amountPaid: 10
      })
    })

    it('[AC4] logs the received webhook and the failure of a settle with the order code and the cause', async () => {
      const info = vi.spyOn(logger, 'info')
      const error = vi.spyOn(logger, 'error')
      await createPayment(USER_ID, 1700000000052)
      provider.webhookOrderCode = 1700000000052
      provider.remoteError = new Error('PayOS is down')

      await request(app).post(WEBHOOK_URL).send({})

      expect(info).toHaveBeenCalledWith('[Payment] webhook received', { orderCode: 1700000000052 })
      expect(error).toHaveBeenCalledWith('[Payment] settle failed', {
        orderCode: 1700000000052,
        cause: 'PayOS is down'
      })
    })
  })
})
