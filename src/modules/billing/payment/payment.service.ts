import { inject, singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { Entity } from '~/core/persistence/entity.util'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { SocketService } from '~/core/realtime/socket.service'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { NotificationService } from '~/modules/notification/public'
import { BILLING_TOKENS } from '../billing.constants'
import { CreditPackageService } from '../package/credit-package.service'
import { CREDIT_LOG_REF_TYPE } from '../wallet/credit-log.constants'
import { LEDGER_NOTE } from '../wallet/ledger-note.util'
import { WalletService } from '../wallet/wallet.service'
import { IPaymentProvider } from './adapters/payment.provider.interface'
import {
  ALLOWED_PREVIOUS_STATUS,
  MS_PER_SECOND,
  ORDER_CODE_COUNTER_MODULUS,
  PAYMENT_CANCEL_PATH,
  PAYMENT_EVENT,
  PAYMENT_LIFETIME_SECONDS,
  PAYMENT_RETURN_PATH,
  PAYMENT_STATUS,
  PaymentStatusType,
  PROVIDER_PAYMENT_STATUS,
  RECONCILE,
  REUSE_MIN_REMAINING_MS,
  SETTLE_RESULT,
  SETTLE_SOURCE,
  SettleResult,
  SettleSource
} from './payment.constants'
import { PaymentResponseDto } from './payment.dto'
import { PaymentMapper } from './payment.mapper'
import type { PaymentType } from './payment.model'
import { IPaymentRepository } from './payment.repository.interface'
import { CreatePaymentBodyType, ProviderPayment } from './payment.type'

type CreatedPayment = { payment: PaymentResponseDto; reused: boolean }
type ReconcileSummary = { scanned: number; settled: number; closed: number; errors: number; durationMs: number }

@singleton()
export class PaymentService {
  private orderCodeCounter = 0

  constructor(
    @inject(BILLING_TOKENS.IPaymentRepository)
    private readonly paymentRepository: IPaymentRepository,
    @inject(BILLING_TOKENS.IPaymentProvider)
    private readonly paymentProvider: IPaymentProvider,
    private readonly creditPackageService: CreditPackageService,
    private readonly paymentMapper: PaymentMapper,
    private readonly walletService: WalletService,
    private readonly socketService: SocketService,
    private readonly notificationService: NotificationService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async create(userId: string, data: CreatePaymentBodyType): Promise<CreatedPayment> {
    const creditPackage = await this.creditPackageService.getDetails(data.packageId)
    const reusable = await this.findReusable(userId, data)
    if (reusable) return { payment: this.paymentMapper.toResponse(reusable), reused: true }

    const orderCode = this.nextOrderCode()
    const expiresAtSeconds = Math.floor(Date.now() / MS_PER_SECOND) + PAYMENT_LIFETIME_SECONDS

    const link = await this.paymentProvider.createPaymentLink({
      orderCode,
      amount: creditPackage.amount,
      description: `SP${orderCode}`,
      returnUrl: `${env.APP_URL}${PAYMENT_RETURN_PATH}`,
      cancelUrl: `${env.APP_URL}${PAYMENT_CANCEL_PATH}`,
      expiredAt: expiresAtSeconds
    })

    try {
      const payment = await this.paymentRepository.create({
        userId,
        orderCode,
        packageId: creditPackage.id,
        amount: creditPackage.amount,
        points: creditPackage.points,
        method: data.method,
        externalId: link.externalId,
        expiresAt: new Date(expiresAtSeconds * MS_PER_SECOND),
        qrCode: link.qrCode,
        accountName: link.accountName,
        accountNumber: link.accountNumber,
        bin: link.bin,
        description: link.description
      })
      return { payment: this.paymentMapper.toResponse(payment), reused: false }
    } catch (error) {
      const winner = isDuplicateKeyError(error) ? await this.findPending(userId, data) : null
      if (!winner) throw error
      return { payment: this.paymentMapper.toResponse(winner), reused: true }
    }
  }

  public async handleWebhook(payload: unknown): Promise<void> {
    const { orderCode } = await this.paymentProvider.verifyWebhook(payload)
    logger.info('[Payment] webhook received', { orderCode })
    await this.settle(orderCode, SETTLE_SOURCE.WEBHOOK).catch((error) => {
      this.logSettleError(orderCode, error)
      throw error
    })
  }

  public async settle(orderCode: number, source: SettleSource): Promise<SettleResult> {
    const payment = await this.paymentRepository.findOne({ orderCode })
    if (!payment || payment.status === PAYMENT_STATUS.SUCCESS) return SETTLE_RESULT.UNCHANGED

    const remote = await this.paymentProvider.getPayment(orderCode)
    return await this.applyRemote(payment, remote, source)
  }

  public async recheck(payment: Entity<PaymentType>): Promise<{ result: SettleResult; remote: ProviderPayment }> {
    const remote = await this.paymentProvider.getPayment(payment.orderCode)
    const result = await this.applyRemote(payment, remote, SETTLE_SOURCE.ADMIN)
    return { result, remote }
  }

  private async applyRemote(
    payment: Entity<PaymentType>,
    remote: ProviderPayment,
    source: SettleSource
  ): Promise<SettleResult> {
    const isShort = remote.amountPaid < payment.amount
    if (isShort && remote.amountPaid > 0) await this.recordShortPayment(payment, remote.amountPaid)

    switch (remote.status) {
      case PROVIDER_PAYMENT_STATUS.PAID:
        if (isShort) {
          logger.warn('[Payment] amount not covered', {
            orderCode: payment.orderCode,
            amount: payment.amount,
            amountPaid: remote.amountPaid
          })
          return SETTLE_RESULT.UNCHANGED
        }
        return await this.markPaid(payment, remote.references, source)
      case PROVIDER_PAYMENT_STATUS.CANCELED:
        return await this.close(payment, PAYMENT_STATUS.CANCELED, source)
      case PROVIDER_PAYMENT_STATUS.EXPIRED:
        return await this.close(payment, PAYMENT_STATUS.EXPIRED, source)
      default:
        return SETTLE_RESULT.UNCHANGED
    }
  }

  private async recordShortPayment(payment: Entity<PaymentType>, amountPaid: number): Promise<void> {
    if (payment.amountPaid === amountPaid) return
    await this.paymentRepository.updateOne(
      { _id: payment.id, status: { $ne: PAYMENT_STATUS.SUCCESS } },
      { $set: { amountPaid } }
    )
  }

  public async getDetails(userId: string, paymentId: string): Promise<PaymentResponseDto> {
    const payment = await this.paymentRepository.findById(paymentId)
    if (!payment || payment.userId !== userId) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found')
    }
    return this.paymentMapper.toResponse(payment)
  }

  public async reconcilePending(clock: () => number = Date.now): Promise<ReconcileSummary> {
    const startedAt = clock()
    const summary: ReconcileSummary = { scanned: 0, settled: 0, closed: 0, errors: 0, durationMs: 0 }

    const candidates = await this.paymentRepository.findMany(
      {
        status: PAYMENT_STATUS.PENDING,
        createdAt: { $lte: new Date(startedAt - RECONCILE.MIN_AGE_MS) },
        expiresAt: { $gte: new Date(startedAt - RECONCILE.WINDOW_MS) }
      },
      { sort: { expiresAt: 1 }, limit: RECONCILE.BATCH_SIZE }
    )

    for (const payment of candidates) {
      if (clock() - startedAt >= RECONCILE.TIME_BUDGET_MS) break
      summary.scanned++
      try {
        const result = await this.settle(payment.orderCode, SETTLE_SOURCE.JOB)
        if (result === SETTLE_RESULT.SETTLED) summary.settled++
        if (result === SETTLE_RESULT.CLOSED) summary.closed++
      } catch (error) {
        summary.errors++
        this.logSettleError(payment.orderCode, error)
      }
    }

    const expired = await this.paymentRepository.updateMany(
      { status: PAYMENT_STATUS.PENDING, expiresAt: { $lt: new Date(startedAt - RECONCILE.WINDOW_MS) } },
      { status: PAYMENT_STATUS.EXPIRED }
    )
    summary.closed += expired.modified

    summary.durationMs = clock() - startedAt
    logger.info('[Payment] reconcile run', summary)
    return summary
  }

  private async findReusable(userId: string, data: CreatePaymentBodyType): Promise<Entity<PaymentType> | null> {
    const pending = await this.findPending(userId, data)
    if (!pending) return null
    if (pending.expiresAt && pending.expiresAt.getTime() - Date.now() >= REUSE_MIN_REMAINING_MS) return pending

    await this.settle(pending.orderCode, SETTLE_SOURCE.CREATE).catch((error) =>
      this.logSettleError(pending.orderCode, error)
    )
    await this.close(pending, PAYMENT_STATUS.EXPIRED, SETTLE_SOURCE.CREATE)
    return null
  }

  private async findPending(userId: string, data: CreatePaymentBodyType): Promise<Entity<PaymentType> | null> {
    return await this.paymentRepository.findOne({
      userId,
      packageId: data.packageId,
      method: data.method,
      status: PAYMENT_STATUS.PENDING
    })
  }

  private async markPaid(
    payment: Entity<PaymentType>,
    references: string[],
    source: SettleSource
  ): Promise<SettleResult> {
    const settled = await this.transactionRunner.run(async () => {
      const updated = await this.paymentRepository.updateOne(
        { _id: payment.id, status: { $in: ALLOWED_PREVIOUS_STATUS[PAYMENT_STATUS.SUCCESS] } },
        {
          $set: {
            status: PAYMENT_STATUS.SUCCESS,
            paidAt: new Date(),
            ...(references.length > 0 ? { bankReferences: references } : {})
          },
          $unset: { amountPaid: 1 }
        }
      )
      if (!updated) return false

      await this.walletService.grant({
        userId: payment.userId,
        points: payment.points,
        refType: CREDIT_LOG_REF_TYPE.PAYMENT,
        refId: payment.id,
        ...LEDGER_NOTE.topUp(payment)
      })
      return true
    })

    if (!settled) return SETTLE_RESULT.UNCHANGED
    this.announce(payment, PAYMENT_STATUS.SUCCESS, source)
    await this.notificationService.notifyPaymentSucceeded({
      userId: payment.userId,
      paymentId: payment.id,
      credits: payment.points
    })
    return SETTLE_RESULT.SETTLED
  }

  private async close(
    payment: Entity<PaymentType>,
    to: PaymentStatusType,
    source: SettleSource
  ): Promise<SettleResult> {
    const updated = await this.paymentRepository.updateOne(
      { _id: payment.id, status: { $in: ALLOWED_PREVIOUS_STATUS[to] } },
      { status: to }
    )
    if (!updated) return SETTLE_RESULT.UNCHANGED
    this.announce(payment, to, source)
    return SETTLE_RESULT.CLOSED
  }

  private announce(payment: Entity<PaymentType>, to: PaymentStatusType, source: SettleSource): void {
    logger.info('[Payment] status changed', {
      orderCode: payment.orderCode,
      paymentId: payment.id,
      from: payment.status,
      to,
      source
    })
    this.socketService.emit(payment.userId, PAYMENT_EVENT.UPDATED, {
      paymentId: payment.id,
      status: to
    })
  }

  private logSettleError(orderCode: number, error: unknown): void {
    logger.error('[Payment] settle failed', { orderCode, cause: error instanceof Error ? error.message : 'unknown' })
  }

  private nextOrderCode(): number {
    this.orderCodeCounter = (this.orderCodeCounter + 1) % ORDER_CODE_COUNTER_MODULUS
    return Date.now() * ORDER_CODE_COUNTER_MODULUS + this.orderCodeCounter
  }
}
