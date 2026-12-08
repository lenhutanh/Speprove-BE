import { CreatePaymentLinkParams, CreatePaymentLinkResult, ProviderPayment } from '../payment.type'

export interface IPaymentProvider {
  createPaymentLink(params: CreatePaymentLinkParams): Promise<CreatePaymentLinkResult>
  verifyWebhook(payload: unknown): Promise<{ orderCode: number }>
  getPayment(orderCode: number): Promise<ProviderPayment>
}
