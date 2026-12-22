export const ACCOUNT_TOKENS = {
  IAccountRepository: Symbol('IAccountRepository')
} as const

export const ACCOUNT_STATUS = {
  ACTIVE: 'ACTIVE',
  LOCKED: 'LOCKED'
} as const

export type AccountStatusType = (typeof ACCOUNT_STATUS)[keyof typeof ACCOUNT_STATUS]

export const ACCOUNT_LIMITS = {
  FULL_NAME_MIN: 1,
  FULL_NAME_MAX: 56
} as const

export const FREE_SIGNUP_BALANCE = 50
