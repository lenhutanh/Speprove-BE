import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { CreditPackageType } from './credit-package.model'

export type ICreditPackageRepository = IBaseRepository<CreditPackageType>
