import { inject, singleton } from 'tsyringe'
import { getActorId } from '~/core/context/request-context'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { AccountService } from '~/modules/account/public'
import { BILLING_TOKENS } from '../billing.constants'
import { PAYMENT_STATUS, SETTLE_RESULT } from './payment.constants'
import { AdminPaymentResponseDto, PaymentRecheckDto, PaymentSummaryDto } from './payment.dto'
import { PaymentMapper } from './payment.mapper'
import type { PaymentType } from './payment.model'
import { IPaymentRepository } from './payment.repository.interface'
import { PaymentService } from './payment.service'
import { PaymentListQuery, PaymentMatch, PaymentSummaryQuery } from './payment.type'

const ORDER_DIGITS_ONLY = /^(\d+)$/
const ORDER_DIGITS_IN_NOTE = /SP(\d+)/i
/** An address such as sp4@example.com is not a transfer note */
const EMAIL = /\S*@\S*/g

const readOrderDigits = (search: string) =>
  (ORDER_DIGITS_ONLY.exec(search) ?? ORDER_DIGITS_IN_NOTE.exec(search.replace(EMAIL, '')))?.[1]

@singleton()
export class PaymentAdminService {
  constructor(
    @inject(BILLING_TOKENS.IPaymentRepository) private readonly paymentRepository: IPaymentRepository,
    private readonly paymentService: PaymentService,
    private readonly accountService: AccountService,
    private readonly paymentMapper: PaymentMapper
  ) {}

  public async getList(query: PaymentListQuery): Promise<Page<AdminPaymentResponseDto>> {
    const { data, meta } = await this.paymentRepository.listMatching(query, await this.toMatch(query))
    return { data: await this.toAdminResponses(data), meta }
  }

  public async getSummary(query: PaymentSummaryQuery): Promise<PaymentSummaryDto> {
    const counts = await this.paymentRepository.countByStatus(await this.toMatch(query))
    return { total: counts.pending + counts.success + counts.canceled + counts.expired, ...counts }
  }

  public async recheck(paymentId: string): Promise<PaymentRecheckDto> {
    const payment = await this.findOrThrow(paymentId)
    if (payment.status === PAYMENT_STATUS.SUCCESS) {
      const [response] = await this.toAdminResponses([payment])
      return { payment: response, result: SETTLE_RESULT.UNCHANGED, provider: null }
    }

    const { result, remote } = await this.paymentService.recheck(payment)
    logger.info('[Payment] checked by an admin', {
      actorId: getActorId(),
      paymentId,
      orderCode: payment.orderCode,
      result
    })

    const [response] = await this.toAdminResponses([await this.findOrThrow(paymentId)])
    return { payment: response, result, provider: { status: remote.status, amountPaid: remote.amountPaid } }
  }

  private async findOrThrow(paymentId: string): Promise<Entity<PaymentType>> {
    const payment = await this.paymentRepository.findById(paymentId)
    if (!payment) throw new AppError(ERROR_CODES.NOT_FOUND, 'Payment not found')
    return payment
  }

  private async toAdminResponses(payments: Entity<PaymentType>[]): Promise<AdminPaymentResponseDto[]> {
    const users = await this.accountService.findSummaries(payments.map((payment) => payment.userId))
    return payments.map((payment) => this.paymentMapper.toAdminResponse(payment, users.get(payment.userId) ?? null))
  }

  private async toMatch({ search, from, to }: PaymentSummaryQuery): Promise<PaymentMatch> {
    if (!search) return { from, to }
    const userIds = await this.accountService.findIdsBySearch(search)
    return { from, to, found: { userIds, orderDigits: readOrderDigits(search) } }
  }
}
