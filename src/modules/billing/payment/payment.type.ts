import z from 'zod'
import { ProviderPaymentStatus } from './payment.constants'
import { Entity } from '~/core/persistence/entity.util'
import { ListQuery } from '~/core/persistence/list'
import type { PaymentType } from './payment.model'
import { createPaymentSchema, PAYMENT_LIST, paymentSummarySchema } from './payment.validation'

export type CreatePaymentLinkParams = {
  orderCode: number
  amount: number
  description: string
  returnUrl: string
  cancelUrl: string
  expiredAt: number
}

export type CreatePaymentLinkResult = {
  externalId: string
  qrCode: string
  accountName: string
  accountNumber: string
  bin: string
  description: string
}

export type ProviderPayment = {
  status: ProviderPaymentStatus
  amount: number
  amountPaid: number
  references: string[]
}

export type CreatePaymentBodyType = z.infer<typeof createPaymentSchema>['body']

export type PaymentListQuery = ListQuery<typeof PAYMENT_LIST>

export type PaymentSummaryQuery = z.infer<typeof paymentSummarySchema>['query']

export type PaymentMatch = {
  from?: Date
  to?: Date
  found?: { userIds: string[]; orderDigits?: string }
}

export type PaymentsToHandle = { overdue: Entity<PaymentType>[]; underpaid: Entity<PaymentType>[] }

export type DayRevenue = { date: string; amount: number }
