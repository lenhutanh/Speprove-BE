import crypto from 'node:crypto'

const MS_PER_SECOND = 1000

export const generateOtp = (): string => {
  return crypto.randomInt(100000, 1000000).toString()
}

export const generateSecureToken = (): string => {
  return crypto.randomBytes(32).toString('hex')
}

export const normalizeEmail = (email: string): string => email.toLowerCase().trim()

export const getRemainingSeconds = (expiresAtMs: number): number =>
  Math.ceil((expiresAtMs - Date.now()) / MS_PER_SECOND)
