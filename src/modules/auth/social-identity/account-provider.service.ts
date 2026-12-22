import { inject, singleton } from 'tsyringe'
import { IAccountProviderRepository } from './account-provider.repository.interface'
import { LoginProviderType } from '~/modules/auth/auth.constants'
import { ACCOUNT_PROVIDER_TOKENS } from '~/modules/auth/social-identity/account-provider.constants'

@singleton()
export class AccountProviderService {
  constructor(
    @inject(ACCOUNT_PROVIDER_TOKENS.IAccountProviderRepository)
    private readonly accountProviderRepository: IAccountProviderRepository
  ) {}

  public async findByProvider(providerId: string, provider: LoginProviderType) {
    return await this.accountProviderRepository.findOne({ providerId, provider })
  }

  public async create(data: any) {
    return await this.accountProviderRepository.create(data)
  }
}
