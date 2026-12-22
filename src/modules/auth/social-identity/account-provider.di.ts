import { container } from 'tsyringe'
import { AccountProviderRepository } from './account-provider.repository'
import { ACCOUNT_PROVIDER_TOKENS } from '~/modules/auth/social-identity/account-provider.constants'

export const registerAccountProviderModule = () => {
  container.registerSingleton(ACCOUNT_PROVIDER_TOKENS.IAccountProviderRepository, AccountProviderRepository)
}
