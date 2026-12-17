import { z } from 'zod'

export const EMAIL_RULE = /^\S+@\S+\.\S+$/
export const EMAIL_RULE_MESSAGE = 'Email is invalid (example@gmail.com)'

export const PASSWORD_MAX_BYTES = 72
export const PASSWORD_RULE = /^(?=.*[a-zA-Z])(?=.*\d)[A-Za-z\d\W]{8,72}$/
export const PASSWORD_RULE_MESSAGE = 'Password must include at least 1 letter, 1 number, and be 8 to 72 characters'
export const PASSWORD_BYTES_MESSAGE = 'Password must not exceed 72 bytes'

export const OTP_RULE = /^[0-9]{6}$/
export const OTP_RULE_MESSAGE = 'OTP is invalid'

export const OBJECT_ID_RULE = /^[0-9a-fA-F]{24}$/
export const OBJECT_ID_RULE_MESSAGE = 'Invalid ObjectId format'

export const objectIdSchema = z.string().regex(OBJECT_ID_RULE, OBJECT_ID_RULE_MESSAGE)

export const emailSchema = z.string().trim().toLowerCase().regex(EMAIL_RULE, EMAIL_RULE_MESSAGE)
export const passwordSchema = z
  .string()
  .regex(PASSWORD_RULE, PASSWORD_RULE_MESSAGE)
  .refine((val) => Buffer.byteLength(val, 'utf8') <= PASSWORD_MAX_BYTES, PASSWORD_BYTES_MESSAGE)

export const requiredString = (min = 1, max = 255, trim = true) => {
  const base = trim ? z.string().trim() : z.string()
  return base.min(min).max(max)
}

export const otpSchema = z.string().regex(OTP_RULE, OTP_RULE_MESSAGE)

export const duplicateIndexes = (values: string[], keyOf: (value: string) => string): number[] => {
  const seen = new Set<string>()
  return values.flatMap((value, index) => {
    const key = keyOf(value)
    if (seen.has(key)) return [index]
    seen.add(key)
    return []
  })
}

const DECIMAL_TOLERANCE = 1e-9

export const hasAtMostDecimals = (value: number, digits: number): boolean => {
  const scaled = value * 10 ** digits
  return Number.isFinite(scaled) && Math.abs(scaled - Math.round(scaled)) < DECIMAL_TOLERANCE
}
