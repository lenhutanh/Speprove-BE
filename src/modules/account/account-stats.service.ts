import { inject, singleton } from 'tsyringe'
import { periodOf, StatsDays } from '~/core/utils/period.util'
import { watchSlow } from '~/core/utils/slow-read.util'
import { ACCOUNT_TOKENS } from './account.constants'
import { AccountStatsDto } from './account.dto'
import { IAccountRepository } from './account.repository.interface'

@singleton()
export class AccountStatsService {
  constructor(@inject(ACCOUNT_TOKENS.IAccountRepository) private readonly accountRepository: IAccountRepository) {}

  public async getStats(days: StatsDays): Promise<AccountStatsDto> {
    const created = await watchSlow('account', days, () => this.accountRepository.countCreated(periodOf(days)))
    return { created }
  }
}
