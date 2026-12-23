import { inject, singleton } from 'tsyringe'
import { Page } from '~/core/persistence/list'
import { AccountService } from '~/modules/account/public'
import { BILLING_TOKENS } from '../billing.constants'
import { IPaymentRepository } from '../payment/payment.repository.interface'
import { CREDIT_LOG_REF_TYPE } from './credit-log.constants'
import { AdminCreditLogResponseDto } from './credit-log.dto'
import { CreditLogMapper } from './credit-log.mapper'
import { ICreditLogRepository } from './credit-log.repository.interface'
import { AdminCreditLogQuery } from './credit-log.type'
import { ADMIN_CREDIT_LOG_LIST } from './credit-log.validation'

@singleton()
export class CreditLogAdminService {
  constructor(
    @inject(BILLING_TOKENS.ICreditLogRepository) private readonly creditLogRepository: ICreditLogRepository,
    @inject(BILLING_TOKENS.IPaymentRepository) private readonly paymentRepository: IPaymentRepository,
    private readonly accountService: AccountService,
    private readonly creditLogMapper: CreditLogMapper
  ) {}

  public async getList(query: AdminCreditLogQuery): Promise<Page<AdminCreditLogResponseDto>> {
    const { data, meta } = await this.creditLogRepository.list(ADMIN_CREDIT_LOG_LIST, query)
    const paymentIds = data.flatMap((row) =>
      row.refType === CREDIT_LOG_REF_TYPE.PAYMENT && row.refId ? [row.refId] : []
    )
    const actorIds = data.flatMap((row) => (row.createdBy ? [row.createdBy] : []))
    const [orderCodes, actors] = await Promise.all([
      this.findOrderCodes(paymentIds),
      this.accountService.findSummaries(actorIds)
    ])

    const rows = data.map((row) => ({
      ...this.creditLogMapper.toResponse(row),
      actor: row.createdBy ? { id: row.createdBy, fullName: actors.get(row.createdBy)?.fullName ?? null } : null,
      orderCode: (row.refId && orderCodes.get(row.refId)) || null
    }))
    return { data: rows, meta }
  }

  private async findOrderCodes(paymentIds: string[]): Promise<Map<string, number>> {
    if (paymentIds.length === 0) return new Map()
    const payments = await this.paymentRepository.findMany(
      { _id: { $in: paymentIds } },
      { select: 'orderCode', limit: paymentIds.length }
    )
    return new Map(payments.map((payment) => [payment.id, payment.orderCode]))
  }
}
