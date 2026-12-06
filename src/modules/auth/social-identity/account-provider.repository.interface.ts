import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { AccountProviderType } from './account-provider.model'

export type IAccountProviderRepository = IBaseRepository<AccountProviderType>
