import { ListQuery } from '~/core/persistence/list'
import { CREDIT_LOG_LIST } from './credit-log.validation'

export type GetListCreditLogQuery = ListQuery<typeof CREDIT_LOG_LIST>
