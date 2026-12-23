import { ListQuery } from '~/core/persistence/list'
import { CreditLogKind, CreditLogRefType } from './credit-log.constants'
import { ADMIN_CREDIT_LOG_LIST, CREDIT_LOG_LIST } from './credit-log.validation'

export type GetListCreditLogQuery = ListQuery<typeof CREDIT_LOG_LIST>

export type AdminCreditLogQuery = ListQuery<typeof ADMIN_CREDIT_LOG_LIST>

export type LedgerRef = { refType: CreditLogRefType; refId: string }

export type LedgerNote = {
  description: string
  descriptionKey?: string
  descriptionMetadata?: Record<string, unknown>
}

export type LedgerEntryInput = LedgerNote &
  Partial<LedgerRef> & {
    userId: string
    type: CreditLogKind
    amount: number
    balanceBefore: number
    balanceAfter: number
  }
