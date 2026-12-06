import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { CreditLogType } from './credit-log.model'

export type ICreditLogRepository = IBaseRepository<CreditLogType>
