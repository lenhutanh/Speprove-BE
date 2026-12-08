import { inject, singleton } from 'tsyringe'
import { BILLING_TOKENS } from '../billing.constants'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE } from './credit-log.constants'
import { ICreditLogRepository } from './credit-log.repository.interface'
import { GetListCreditLogQuery, LedgerEntryInput } from './credit-log.type'
import { CreditLogMapper } from './credit-log.mapper'
import { CREDIT_LOG_LIST } from './credit-log.validation'

@singleton()
export class CreditLogService {
  constructor(
    @inject(BILLING_TOKENS.ICreditLogRepository)
    private readonly creditLogRepository: ICreditLogRepository,
    private readonly creditLogMapper: CreditLogMapper
  ) {}

  public async create(entry: LedgerEntryInput) {
    return await this.creditLogRepository.create({
      userId: entry.userId,
      type: entry.type,
      amount: entry.amount,
      description: entry.description,
      descriptionKey: entry.descriptionKey,
      descriptionMetadata: entry.descriptionMetadata ? new Map(Object.entries(entry.descriptionMetadata)) : undefined,
      refType: entry.refType,
      refId: entry.refId,
      balanceBefore: entry.balanceBefore,
      balanceAfter: entry.balanceAfter
    })
  }

  public async findCharge(userId: string, refId: string) {
    return await this.creditLogRepository.findOne({
      userId,
      type: CREDIT_LOG_TYPE.MINUS,
      refType: CREDIT_LOG_REF_TYPE.USAGE,
      refId
    })
  }

  public async getList(userId: string, query: GetListCreditLogQuery) {
    const { data, meta } = await this.creditLogRepository.list(CREDIT_LOG_LIST, query, { userId })
    return { data: this.creditLogMapper.toResponseList(data), meta }
  }
}
