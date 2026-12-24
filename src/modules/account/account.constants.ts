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
  FULL_NAME_MAX: 56,
  PHONE_MIN_DIGITS: 8,
  PHONE_MAX_DIGITS: 15,
  TARGET_BAND_MIN: 4,
  TARGET_BAND_MAX: 9,
  TARGET_BAND_STEP: 0.5,
  BIO_MAX: 150,
  INTERESTS_MAX: 3
} as const

export const OCCUPATION = {
  PUPIL: 'PUPIL',
  STUDENT: 'STUDENT',
  WORKING: 'WORKING',
  OTHER: 'OTHER'
} as const

export type OccupationType = (typeof OCCUPATION)[keyof typeof OCCUPATION]

export const INTEREST = {
  TRAVEL: 'TRAVEL',
  MOVIES: 'MOVIES',
  MUSIC: 'MUSIC',
  SPORTS: 'SPORTS',
  READING: 'READING',
  COOKING: 'COOKING',
  TECHNOLOGY: 'TECHNOLOGY',
  GAMES: 'GAMES'
} as const

export type InterestType = (typeof INTEREST)[keyof typeof INTEREST]

export const PHONE_PATTERN = /^\+?\d{8,15}$/
export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export const FREE_SIGNUP_BALANCE = 100
