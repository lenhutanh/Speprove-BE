import { Compared } from '~/core/utils/period.util'
import type { AccountSummaryDto } from '~/modules/account/public'
import { PaymentStatusType, ProviderPaymentStatus, SettleResult } from './payment.constants'
import { DayRevenue } from './payment.type'

export type PaymentResponseDto = {
  id: string
  orderCode: number
  amount: number
  points: number
  status: string
  method: string
  expiresAt: Date
  createdAt: Date
  qrCode: string
  accountName: string
  accountNumber: string
  bin: string
  description: string
}

export type AdminPaymentResponseDto = {
  id: string
  orderCode: number
  user: AccountSummaryDto | null
  amount: number
  points: number
  method: string
  status: string
  description: string
  externalId: string
  bankReferences: string[]
  createdAt: Date
  expiresAt: Date
  paidAt: Date | null
}

export type PaymentSummaryDto = Record<PaymentStatusType, number> & { total: number }

export type PaymentRecheckDto = {
  payment: AdminPaymentResponseDto
  result: SettleResult
  provider: { status: ProviderPaymentStatus; amountPaid: number } | null
}

export type OpenPaymentDto = { id: string; userId: string; orderCode: number; amount: number; amountPaid: number }

export type PaymentsToHandleDto = { overdue: OpenPaymentDto[]; underpaid: OpenPaymentDto[] }

export type PaymentStatsDto = { revenue: Compared; days: DayRevenue[]; overdue: number }
