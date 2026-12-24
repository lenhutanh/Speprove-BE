import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '~/core/logging/logger'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { SocketService } from '~/core/realtime/socket.service'
import { Account } from '~/modules/account/account.model'
import { BILLING_TOKENS } from '~/modules/billing/billing.constants'
import { PAYMENT_STATUS, PROVIDER_PAYMENT_STATUS, RECONCILE } from '~/modules/billing/payment/payment.constants'
import { Payment } from '~/modules/billing/payment/payment.model'
import { PaymentService } from '~/modules/billing/payment/payment.service'
import { ProviderPayment } from '~/modules/billing/payment/payment.type'
import { createAccount, createPayment } from './billing.fixtures'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

const SECOND = 1000
const HOUR = 60 * 60 * SECOND

const remote = (status: ProviderPayment['status'], amountPaid = 50000): ProviderPayment => ({
  status,
  amount: 50000,
  amountPaid,
  references: []
})

const provider = {
  answers: new Map<number, ProviderPayment | Error>(),
  asked: [] as number[]
}

const fakeProvider = {
  getPayment: async (orderCode: number) => {
    provider.asked.push(orderCode)
    const answer = provider.answers.get(orderCode) ?? remote(PROVIDER_PAYMENT_STATUS.PENDING, 0)
    if (answer instanceof Error) throw answer
    return { ...answer, references: [`bank-${orderCode}`] }
  }
}

describe('billing payment reconcile job', () => {
  let payments: PaymentService
  const now = Date.now()
  const clock = () => now

  const pendingPayment = (accountId: unknown, orderCode: number, ageMs: number, expiresInMs = 10 * 60 * SECOND) =>
    createPayment(String(accountId), orderCode, {
      createdAt: new Date(now - ageMs),
      expiresAt: new Date(now + expiresInMs)
    })

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(BILLING_TOKENS.IPaymentProvider, fakeProvider)
    container.registerInstance(SocketService, { emit: vi.fn() } as never)
    await startMongo()
    payments = container.resolve(PaymentService)
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    provider.answers = new Map()
    provider.asked = []
  })

  it('[AC4] asks PayOS about nothing and writes nothing when no payment is pending', async () => {
    const summary = await payments.reconcilePending(clock)

    expect(summary).toMatchObject({ scanned: 0, settled: 0, closed: 0, errors: 0 })
    expect(provider.asked).toEqual([])
  })

  it('[AC4] credits a payment that PayOS reports paid once the webhook did not come', async () => {
    const account = await createAccount(0)
    const payment = await pendingPayment(account._id, 1700000000100, 2 * 60 * SECOND)
    provider.answers.set(1700000000100, remote(PROVIDER_PAYMENT_STATUS.PAID))

    const summary = await payments.reconcilePending(clock)

    expect(summary).toMatchObject({ scanned: 1, settled: 1, closed: 0, errors: 0 })
    expect((await Payment.findById(payment._id))?.status).toBe(PAYMENT_STATUS.SUCCESS)
    expect((await Account.findById(account._id))?.balance).toBe(100)
  })

  it('[AC4] leaves a payment younger than 30 seconds to the webhook', async () => {
    const account = await createAccount(0)
    await pendingPayment(account._id, 1700000000101, RECONCILE.MIN_AGE_MS - SECOND)

    await payments.reconcilePending(clock)

    expect(provider.asked).toEqual([])
  })

  it('[AC4] closes payments that PayOS reports canceled or expired and leaves a pending one', async () => {
    const account = await createAccount(0)
    const canceled = await pendingPayment(account._id, 1700000000102, 2 * 60 * SECOND)
    const expired = await pendingPayment(account._id, 1700000000103, 2 * 60 * SECOND)
    const waiting = await pendingPayment(account._id, 1700000000104, 2 * 60 * SECOND)
    provider.answers.set(1700000000102, remote(PROVIDER_PAYMENT_STATUS.CANCELED, 0))
    provider.answers.set(1700000000103, remote(PROVIDER_PAYMENT_STATUS.EXPIRED, 0))

    const summary = await payments.reconcilePending(clock)

    expect(summary).toMatchObject({ scanned: 3, settled: 0, closed: 2 })
    expect((await Payment.findById(canceled._id))?.status).toBe(PAYMENT_STATUS.CANCELED)
    expect((await Payment.findById(expired._id))?.status).toBe(PAYMENT_STATUS.EXPIRED)
    expect((await Payment.findById(waiting._id))?.status).toBe(PAYMENT_STATUS.PENDING)
  })

  it('keeps what PayOS received while it is less than the price, and drops it once the payment is paid', async () => {
    const account = await createAccount(0)
    const payment = await pendingPayment(account._id, 1700000000105, 2 * 60 * SECOND)
    provider.answers.set(1700000000105, remote(PROVIDER_PAYMENT_STATUS.PENDING, 20000))

    await payments.reconcilePending(clock)
    expect(await Payment.findById(payment._id).lean()).toMatchObject({
      status: PAYMENT_STATUS.PENDING,
      amountPaid: 20000
    })

    provider.answers.set(1700000000105, remote(PROVIDER_PAYMENT_STATUS.PAID))
    await payments.reconcilePending(clock)
    const paid = await Payment.findById(payment._id).lean()
    expect(paid).toMatchObject({ status: PAYMENT_STATUS.SUCCESS, bankReferences: ['bank-1700000000105'] })
    expect(paid).not.toHaveProperty('amountPaid')
  })

  it('[AC4] reads at most 20 payments in a run, the oldest first', async () => {
    const account = await createAccount(0)
    for (let index = 0; index < RECONCILE.BATCH_SIZE + 5; index++) {
      await pendingPayment(account._id, 1700000000200 + index, 60 * SECOND, (index + 1) * 60 * SECOND)
    }

    const summary = await payments.reconcilePending(clock)

    expect(summary.scanned).toBe(RECONCILE.BATCH_SIZE)
    expect(provider.asked[0]).toBe(1700000000200)
    expect(provider.asked).not.toContain(1700000000200 + RECONCILE.BATCH_SIZE)
  })

  it('[AC4] stops a run when its time budget is used and leaves the rest to the next run', async () => {
    const account = await createAccount(0)
    for (let index = 0; index < 5; index++) {
      await pendingPayment(account._id, 1700000000300 + index, 60 * SECOND, (index + 1) * 60 * SECOND)
    }
    let elapsed = 0
    const slowClock = () => now + (elapsed += RECONCILE.TIME_BUDGET_MS / 2 - 1)

    const summary = await payments.reconcilePending(slowClock)

    expect(summary.scanned).toBeLessThan(5)
    expect(summary.scanned).toBeGreaterThan(0)
  })

  it('[AC4] counts a failing or slow PayOS call as an error and goes on with the next payment', async () => {
    const account = await createAccount(0)
    await pendingPayment(account._id, 1700000000400, 2 * 60 * SECOND, 60 * SECOND)
    await pendingPayment(account._id, 1700000000401, 2 * 60 * SECOND, 120 * SECOND)
    await pendingPayment(account._id, 1700000000402, 2 * 60 * SECOND, 180 * SECOND)
    provider.answers.set(1700000000400, new AppError('PayOS request failed', 502, ERROR_CODES.EXTERNAL_SERVICE_ERROR))
    provider.answers.set(1700000000401, new AppError('PayOS did not answer in time', 504, ERROR_CODES.SERVICE_TIMEOUT))
    provider.answers.set(1700000000402, remote(PROVIDER_PAYMENT_STATUS.PAID))

    const summary = await payments.reconcilePending(clock)

    expect(summary).toMatchObject({ scanned: 3, settled: 1, errors: 2 })
    expect(await Payment.countDocuments({ status: PAYMENT_STATUS.PENDING })).toBe(2)
  })

  it('[AC4] closes a payment pending for more than 24 hours after its expiry without asking PayOS', async () => {
    const account = await createAccount(0)
    const abandoned = await pendingPayment(account._id, 1700000000500, 30 * HOUR, -(RECONCILE.WINDOW_MS + HOUR))

    const summary = await payments.reconcilePending(clock)

    expect(provider.asked).toEqual([])
    expect(summary.closed).toBe(1)
    expect((await Payment.findById(abandoned._id))?.status).toBe(PAYMENT_STATUS.EXPIRED)
  })

  it('[AC4] still reads a payment that expired less than 24 hours ago, so a late payment is credited', async () => {
    const account = await createAccount(0)
    const late = await pendingPayment(account._id, 1700000000501, 2 * HOUR, -HOUR)
    provider.answers.set(1700000000501, remote(PROVIDER_PAYMENT_STATUS.PAID))

    await payments.reconcilePending(clock)

    expect((await Payment.findById(late._id))?.status).toBe(PAYMENT_STATUS.SUCCESS)
    expect((await Account.findById(account._id))?.balance).toBe(100)
  })

  it('[AC4] writes one line per run with what it scanned, settled, closed and the errors', async () => {
    const info = vi.spyOn(logger, 'info')
    const account = await createAccount(0)
    await pendingPayment(account._id, 1700000000800, 2 * 60 * SECOND)
    provider.answers.set(1700000000800, remote(PROVIDER_PAYMENT_STATUS.PAID))

    await payments.reconcilePending(clock)

    expect(info).toHaveBeenCalledWith('[Payment] reconcile run', {
      scanned: 1,
      settled: 1,
      closed: 0,
      errors: 0,
      durationMs: 0
    })
  })
})
