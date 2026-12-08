import z from 'zod'
import { ProviderPaymentStatus } from './payment.constants'
import { createPaymentSchema } from './payment.validation'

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
