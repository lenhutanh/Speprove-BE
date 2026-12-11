import { vi } from 'vitest'
import { IPaymentProvider } from '~/modules/billing/payment/adapters/payment.provider.interface'
import { PROVIDER_PAYMENT_STATUS } from '~/modules/billing/payment/payment.constants'
import { CreatePaymentLinkParams, ProviderPayment } from '~/modules/billing/payment/payment.type'
import { USER_ID } from './billing.fixtures'
import { accessTokenForUser } from '../../support/tokens'

export const PAID: ProviderPayment = {
  status: PROVIDER_PAYMENT_STATUS.PAID,
  amount: 50000,
  amountPaid: 50000,
  references: []
}

export const provider = {
  linkParams: [] as CreatePaymentLinkParams[],
  remote: PAID,
  remoteError: undefined as unknown,
  verifyError: undefined as unknown,
  webhookOrderCode: 0
}

export const fakeProvider: IPaymentProvider = {
  createPaymentLink: async (params) => {
    provider.linkParams.push(params)
    return {
      externalId: `link-${provider.linkParams.length}`,
      qrCode: 'qr-data',
      accountName: 'ACCOUNT',
      accountNumber: '123456',
      bin: '970422',
      description: 'desc'
    }
  },
  verifyWebhook: async () => {
    if (provider.verifyError) throw provider.verifyError
    return { orderCode: provider.webhookOrderCode }
  },
  getPayment: async (orderCode) => {
    if (provider.remoteError) throw provider.remoteError
    return { ...provider.remote, references: [`bank-${orderCode}`] }
  }
}

export const socket = { emit: vi.fn() }

export const UNKNOWN_ACCOUNT_ID = '64b0000000000000000000aa'
export const WEBHOOK_URL = '/api/v1/payment/webhook/payos'
export const auth = (userId = USER_ID) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })
export const remote = (status: ProviderPayment['status'], amountPaid = 50000): ProviderPayment => ({
  status,
  amount: 50000,
  amountPaid,
  references: []
})
