import { beforeEach, describe, expect, it, vi } from 'vitest'

const client = vi.hoisted(() => ({
  create: vi.fn(),
  get: vi.fn(),
  verify: vi.fn(),
  options: undefined as unknown
}))

vi.mock('@payos/node', () => {
  class ConnectionTimeoutError extends Error {}
  class PayOS {
    paymentRequests = { create: client.create, get: client.get }
    webhooks = { verify: client.verify }
    constructor(options: unknown) {
      client.options = options
    }
  }
  return { PayOS, ConnectionTimeoutError }
})

import { ConnectionTimeoutError } from '@payos/node'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { PayOSProvider } from '~/modules/billing/payment/adapters/payos.provider'
import { PROVIDER_PAYMENT_STATUS } from '~/modules/billing/payment/payment.constants'

const link = (status: string, amountPaid = 0) => ({
  id: 'link',
  orderCode: 1,
  amount: 50000,
  amountPaid,
  status,
  transactions: amountPaid ? [{ reference: 'FT1' }, { reference: 'FT2' }] : []
})

describe('PayOSProvider', () => {
  let provider: PayOSProvider

  beforeEach(() => {
    vi.clearAllMocks()
    provider = new PayOSProvider()
  })

  it('[AC4] uses its own timeout and no retry of the SDK', () => {
    expect(client.options).toMatchObject({ timeout: 5000, maxRetries: 0 })
  })

  describe('getPayment', () => {
    it.each([
      ['PAID', PROVIDER_PAYMENT_STATUS.PAID],
      ['PENDING', PROVIDER_PAYMENT_STATUS.PENDING],
      ['PROCESSING', PROVIDER_PAYMENT_STATUS.PENDING],
      ['UNDERPAID', PROVIDER_PAYMENT_STATUS.PENDING],
      ['CANCELLED', PROVIDER_PAYMENT_STATUS.CANCELED],
      ['FAILED', PROVIDER_PAYMENT_STATUS.CANCELED],
      ['EXPIRED', PROVIDER_PAYMENT_STATUS.EXPIRED]
    ])('[AC2] maps the PayOS status %s to %s', async (payosStatus, expected) => {
      client.get.mockResolvedValue(link(payosStatus))

      expect((await provider.getPayment(1)).status).toBe(expected)
    })

    it('[AC2] returns the amount, the paid amount and the bank references', async () => {
      client.get.mockResolvedValue(link('PAID', 50000))

      expect(await provider.getPayment(1)).toEqual({
        status: PROVIDER_PAYMENT_STATUS.PAID,
        amount: 50000,
        amountPaid: 50000,
        references: ['FT1', 'FT2']
      })
    })

    it('[AC4] answers 504 SERVICE_TIMEOUT when PayOS does not answer in time', async () => {
      client.get.mockRejectedValue(new ConnectionTimeoutError(undefined, undefined, undefined, undefined))

      await expect(provider.getPayment(1)).rejects.toMatchObject({
        statusCode: 504,
        code: ERROR_CODES.SERVICE_TIMEOUT.code
      })
    })

    it('[AC4] answers 502 EXTERNAL_SERVICE_ERROR for any other PayOS failure', async () => {
      client.get.mockRejectedValue(new Error('PayOS is down'))

      await expect(provider.getPayment(1)).rejects.toMatchObject({
        statusCode: 502,
        code: ERROR_CODES.EXTERNAL_SERVICE_ERROR.code
      })
    })
  })

  describe('createPaymentLink', () => {
    it('[AC5] passes the expiry to PayOS and returns only what the payment stores', async () => {
      client.create.mockResolvedValue({
        paymentLinkId: 'pl',
        checkoutUrl: 'https://pay',
        qrCode: 'qr',
        accountName: 'name',
        accountNumber: '123',
        bin: '970',
        amount: 50000,
        description: 'desc'
      })

      const params = {
        orderCode: 7,
        amount: 50000,
        description: 'Nap 100 diem',
        returnUrl: 'https://app/result',
        cancelUrl: 'https://app/cancel',
        expiredAt: 1700000900
      }
      const result = await provider.createPaymentLink(params)

      expect(client.create).toHaveBeenCalledWith(params)
      expect(result).toEqual({
        externalId: 'pl',
        qrCode: 'qr',
        accountName: 'name',
        accountNumber: '123',
        bin: '970',
        description: 'desc'
      })
    })
  })

  describe('verifyWebhook', () => {
    it('[AC1] returns the order code of a signed webhook', async () => {
      client.verify.mockResolvedValue({ orderCode: 42, amount: 1 })

      expect(await provider.verifyWebhook({ signature: 'x' })).toEqual({ orderCode: 42 })
    })

    it('[AC1] answers 400 BAD_REQUEST when the signature does not verify', async () => {
      client.verify.mockRejectedValue(new Error('bad signature'))

      await expect(provider.verifyWebhook({})).rejects.toMatchObject({
        statusCode: 400,
        code: ERROR_CODES.BAD_REQUEST.code
      })
    })
  })
})
