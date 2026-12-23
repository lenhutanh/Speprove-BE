export const PAYMENT_METHOD = {
  BANK_TRANSFER: 'bank_transfer'
} as const

export type PaymentMethodType = (typeof PAYMENT_METHOD)[keyof typeof PAYMENT_METHOD]

export const PAYMENT_STATUS = {
  PENDING: 'pending',
  SUCCESS: 'success',
  CANCELED: 'canceled',
  EXPIRED: 'expired'
} as const

export type PaymentStatusType = (typeof PAYMENT_STATUS)[keyof typeof PAYMENT_STATUS]

export const ALLOWED_PREVIOUS_STATUS: Record<PaymentStatusType, readonly PaymentStatusType[]> = {
  [PAYMENT_STATUS.PENDING]: [],
  [PAYMENT_STATUS.SUCCESS]: [PAYMENT_STATUS.PENDING, PAYMENT_STATUS.CANCELED, PAYMENT_STATUS.EXPIRED],
  [PAYMENT_STATUS.CANCELED]: [PAYMENT_STATUS.PENDING],
  [PAYMENT_STATUS.EXPIRED]: [PAYMENT_STATUS.PENDING]
}

export const PROVIDER_PAYMENT_STATUS = {
  PENDING: 'pending',
  PAID: 'paid',
  CANCELED: 'canceled',
  EXPIRED: 'expired'
} as const

export type ProviderPaymentStatus = (typeof PROVIDER_PAYMENT_STATUS)[keyof typeof PROVIDER_PAYMENT_STATUS]

export const SETTLE_SOURCE = {
  WEBHOOK: 'webhook',
  JOB: 'job',
  CREATE: 'create',
  ADMIN: 'admin'
} as const

export type SettleSource = (typeof SETTLE_SOURCE)[keyof typeof SETTLE_SOURCE]

export const SETTLE_RESULT = {
  UNCHANGED: 'unchanged',
  SETTLED: 'settled',
  CLOSED: 'closed'
} as const

export type SettleResult = (typeof SETTLE_RESULT)[keyof typeof SETTLE_RESULT]

export const PAYMENT_EVENT = {
  UPDATED: 'payment:updated'
} as const

export const RECONCILE = {
  INTERVAL_MS: 60 * 1000,
  MIN_AGE_MS: 30 * 1000,
  WINDOW_MS: 24 * 60 * 60 * 1000,
  BATCH_SIZE: 20,
  TIME_BUDGET_MS: 45 * 1000,
  KEEP_COMPLETED_JOBS: 10,
  KEEP_FAILED_JOBS: 50
} as const

export const ORDER_CODE_COUNTER_MODULUS = 100
export const ORDER_CODE_LENGTH = 15
export const PAYOS_MAX_RETRIES = 0

export const MS_PER_SECOND = 1000
export const REUSE_MIN_REMAINING_MS = 3 * 60 * 1000
export const PAYMENT_LIFETIME_SECONDS = 15 * 60
export const OVERDUE_AFTER_MS = 60 * 60 * 1000

export const PAYMENT_RETURN_PATH = '/payment/result'
export const PAYMENT_CANCEL_PATH = '/payment/cancel'
