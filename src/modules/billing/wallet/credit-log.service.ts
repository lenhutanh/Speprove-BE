import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ICreditLogRepository } from './credit-log.repository.interface'
import { GetListCreditLogQuery } from './credit-log.type'
import { CreditLogMapper } from './credit-log.mapper'
import { CREDIT_LOG_LIST } from './credit-log.validation'

@singleton()
export class CreditLogService {
  constructor(
    @inject(TOKENS.ICreditLogRepository)
    private readonly creditLogRepository: ICreditLogRepository,
    private readonly creditLogMapper: CreditLogMapper
  ) {}

  public async create(data: any) {
    if (data.amount !== undefined) {
      data.amount = Math.abs(data.amount)
    }
    return await this.creditLogRepository.create(data)
  }

  public async getList(userId: string, query: GetListCreditLogQuery) {
    const { data, meta } = await this.creditLogRepository.list(CREDIT_LOG_LIST, query, { userId })
    return { data: this.creditLogMapper.toResponseList(data), meta }
  }
}
