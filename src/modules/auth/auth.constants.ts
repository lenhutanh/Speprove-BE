export const LOGIN_PROVIDER = {
  GOOGLE: 'google'
} as const

export type LoginProviderType = (typeof LOGIN_PROVIDER)[keyof typeof LOGIN_PROVIDER]

export const OTP_TYPE = {
  REGISTER: 'REGISTER',
  FORGOT_PASSWORD: 'FORGOT_PASSWORD'
} as const

export type OtpFlowType = (typeof OTP_TYPE)[keyof typeof OTP_TYPE]

export const OTP_POLICY = {
  MAX_ATTEMPTS: 5,
  COOLDOWN_SECONDS: 60
} as const

export const LOGIN_LOCKOUT = {
  MAX_ATTEMPTS: 5,
  ATTEMPT_WINDOW_SECONDS: 900,
  LOCK_DURATION_SECONDS: 900
} as const

/** How long after a sign-in an account without a password may change how it signs in. */
export const RECENT_SIGN_IN_MS = 15 * 60_000

export const AUTH_RATE_LIMITS = {
  LOGIN: { limit: 10, windowMs: 60_000, action: 'auth:login', isStrict: true },
  REGISTER_IP: { limit: 10, windowMs: 3_600_000, action: 'auth:register:ip', isStrict: true },
  REGISTER_EMAIL: { limit: 5, windowMs: 3_600_000, action: 'auth:register:email', isStrict: true },
  FORGOT_PASSWORD_IP: { limit: 10, windowMs: 3_600_000, action: 'auth:forgot:ip', isStrict: true },
  FORGOT_PASSWORD_EMAIL: { limit: 5, windowMs: 3_600_000, action: 'auth:forgot:email', isStrict: true },
  RESEND_OTP_IP: { limit: 10, windowMs: 3_600_000, action: 'auth:resend-otp:ip', isStrict: true },
  RESEND_OTP_EMAIL: { limit: 5, windowMs: 3_600_000, action: 'auth:resend-otp:email', isStrict: true },
  VERIFY_OTP_IP: { limit: 20, windowMs: 600_000, action: 'auth:verify-otp:ip', isStrict: true },
  VERIFY_OTP_EMAIL: { limit: 10, windowMs: 600_000, action: 'auth:verify-otp:email', isStrict: true },
  RESET_PASSWORD: { limit: 5, windowMs: 600_000, action: 'auth:reset-password', isStrict: true },
  CHANGE_EMAIL: { limit: 10, windowMs: 3_600_000, action: 'auth:change-email', isStrict: true },
  CHANGE_EMAIL_ADDRESS: { limit: 5, windowMs: 3_600_000, action: 'auth:change-email:email', isStrict: true },
  VERIFY_CHANGE_EMAIL: { limit: 10, windowMs: 600_000, action: 'auth:verify-change-email', isStrict: true },
  REFRESH: { limit: 10, windowMs: 10_000, action: 'auth:refresh', isStrict: false },
  GOOGLE_MOBILE: { limit: 10, windowMs: 60_000, action: 'auth:google-mobile', isStrict: true }
} as const

export const SOCKET_AUTH_EVENTS = {
  SESSION_REVOKED: 'auth:session-revoked'
} as const

export const SESSION_REVOKE_REASON = {
  LOGOUT: 'LOGOUT',
  PASSWORD_CHANGED: 'PASSWORD_CHANGED',
  PASSWORD_RESET: 'PASSWORD_RESET',
  ACCOUNT_LOCKED: 'ACCOUNT_LOCKED',
  GROUP_CHANGED: 'GROUP_CHANGED',
  TOKEN_REUSE_DETECTED: 'TOKEN_REUSE_DETECTED'
} as const

export const CACHE_CONFIG = {
  REGISTER: {
    PREFIX: 'register',
    TTL: 300
  },
  VERIFY: {
    PREFIX: 'verify',
    TTL: 180
  },
  VERIFY_ATTEMPTS: {
    PREFIX: 'verify-attempts',
    TTL: 180
  },
  OTP_COOLDOWN: {
    PREFIX: 'otp-cooldown',
    TTL: OTP_POLICY.COOLDOWN_SECONDS
  },
  LOGIN_FAIL_COUNT: {
    PREFIX: 'login-fail',
    TTL: LOGIN_LOCKOUT.ATTEMPT_WINDOW_SECONDS
  },
  LOGIN_LOCK: {
    PREFIX: 'login-lock',
    TTL: LOGIN_LOCKOUT.LOCK_DURATION_SECONDS
  },
  RESET_PASSWORD_TOKEN: {
    PREFIX: 'reset-password-token',
    TTL: 300
  },
  CHANGE_EMAIL: {
    PREFIX: 'change-email',
    TTL: 180
  },
  GOOGLE_OAUTH_STATE: {
    PREFIX: 'google-oauth-state',
    TTL: 300
  },
  SOCKET_TICKET: {
    PREFIX: 'socket-ticket',
    TTL: 30
  }
}
