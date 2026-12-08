import { ConnectionTimeoutError, PayOS, type PaymentLinkStatus, type Webhook } from '@payos/node'
import { singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { PAYOS_MAX_RETRIES, PROVIDER_PAYMENT_STATUS, ProviderPaymentStatus } from '../payment.constants'
import { CreatePaymentLinkParams, CreatePaymentLinkResult, ProviderPayment } from '../payment.type'
import { IPaymentProvider } from './payment.provider.interface'

const STATUS_MAP: Record<PaymentLinkStatus, ProviderPaymentStatus> = {
  PAID: PROVIDER_PAYMENT_STATUS.PAID,
  PENDING: PROVIDER_PAYMENT_STATUS.PENDING,
  PROCESSING: PROVIDER_PAYMENT_STATUS.PENDING,
  UNDERPAID: PROVIDER_PAYMENT_STATUS.PENDING,
  CANCELLED: PROVIDER_PAYMENT_STATUS.CANCELED,
  FAILED: PROVIDER_PAYMENT_STATUS.CANCELED,
  EXPIRED: PROVIDER_PAYMENT_STATUS.EXPIRED
}

@singleton()
export class PayOSProvider implements IPaymentProvider {
  private readonly client = new PayOS({
    clientId: env.PAYOS_CLIENT_ID,
    apiKey: env.PAYOS_API_KEY,
    checksumKey: env.PAYOS_CHECKSUM_KEY,
    timeout: env.PAYOS_TIMEOUT_MS,
    maxRetries: PAYOS_MAX_RETRIES
  })

  async createPaymentLink(params: CreatePaymentLinkParams): Promise<CreatePaymentLinkResult> {
    const data = await this.call('create', params.orderCode, () => this.client.paymentRequests.create(params))

    return {
      externalId: data.paymentLinkId,
      qrCode: data.qrCode,
      accountName: data.accountName,
      accountNumber: data.accountNumber,
      bin: data.bin,
      description: data.description
    }
  }

  async verifyWebhook(payload: unknown): Promise<{ orderCode: number }> {
    try {
      const { orderCode } = await this.client.webhooks.verify(payload as Webhook)
      return { orderCode }
    } catch (error) {
      logger.warn('[PayOS] webhook verification failed', { cause: error instanceof Error ? error.message : 'unknown' })
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Invalid webhook payload')
    }
  }

  async getPayment(orderCode: number): Promise<ProviderPayment> {
    const link = await this.call('get', orderCode, () => this.client.paymentRequests.get(orderCode))

    return {
      status: STATUS_MAP[link.status],
      amount: link.amount,
      amountPaid: link.amountPaid,
      references: link.transactions.map((transaction) => transaction.reference)
    }
  }

  private async call<T>(operation: string, orderCode: number, request: () => Promise<T>): Promise<T> {
    const startedAt = Date.now()
    try {
      return await request()
    } catch (error) {
      if (error instanceof ConnectionTimeoutError) {
        throw new AppError(ERROR_CODES.SERVICE_TIMEOUT, 'PayOS did not answer in time', { cause: error })
      }
      throw new AppError(ERROR_CODES.EXTERNAL_SERVICE_ERROR, 'PayOS request failed', { cause: error })
    } finally {
      logger.info('[PayOS] call', { orderCode, operation, durationMs: Date.now() - startedAt })
    }
  }
}
