import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { CreditLogType } from './credit-log.model'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface ICreditLogRepository extends IBaseRepository<CreditLogType> {}
