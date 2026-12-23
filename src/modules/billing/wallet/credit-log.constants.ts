export const CREDIT_LOG_REF_TYPE = {
  PAYMENT: 'payment',
  USAGE: 'usage',
  MANUAL: 'manual',
  REFUND: 'refund',
  REWARD: 'reward'
} as const

export type CreditLogRefType = (typeof CREDIT_LOG_REF_TYPE)[keyof typeof CREDIT_LOG_REF_TYPE]

export const CREDIT_LOG_TYPE = {
  PLUS: 'plus',
  MINUS: 'minus'
} as const

export type CreditLogKind = (typeof CREDIT_LOG_TYPE)[keyof typeof CREDIT_LOG_TYPE]
