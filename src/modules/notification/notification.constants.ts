export const NOTIFICATION_TOKENS = {
  INotificationRepository: Symbol('INotificationRepository'),
  IDeviceTokenRepository: Symbol('IDeviceTokenRepository'),
  IMailProvider: Symbol('IMailProvider'),
  IPushProvider: Symbol('IPushProvider')
} as const

export const NOTIFICATION_KIND = {
  PAYMENT_SUCCEEDED: 'payment_succeeded',
  MOCK_TEST_COMPLETED: 'mock_test_completed',
  ASSESSMENT_FAILED_REFUNDED: 'assessment_failed_refunded',
  LEVEL_TEST_FAILED: 'level_test_failed',
  PATH_REMINDER: 'path_reminder',
  PAYMENT_OVERDUE: 'payment_overdue',
  PAYMENT_UNDERPAID: 'payment_underpaid',
  SCORING_FAILING: 'scoring_failing',
  FORECAST_MISSING: 'forecast_missing',
  SYSTEM_ANNOUNCEMENT: 'system_announcement'
} as const

export type NotificationKind = (typeof NOTIFICATION_KIND)[keyof typeof NOTIFICATION_KIND]

export const NOTIFICATION_REF_TYPE = {
  PAYMENT: 'payment',
  MOCK_TEST: 'mock_test',
  ATTEMPT: 'attempt',
  SYSTEM: 'system'
} as const

export type NotificationRefType = (typeof NOTIFICATION_REF_TYPE)[keyof typeof NOTIFICATION_REF_TYPE]

export const DEVICE_PLATFORM = {
  ANDROID: 'ANDROID',
  WEB: 'WEB'
} as const

export type DevicePlatform = (typeof DEVICE_PLATFORM)[keyof typeof DEVICE_PLATFORM]

export const NOTIFICATION_JOB_NAME = {
  SEND_OTP: 'notification:send-otp',
  SEND_PUSH: 'notification:send-push'
} as const

export const SOCKET_NOTIFICATION_EVENTS = {
  NEW: 'notification:new'
} as const

export const NOTIFICATION_TTL_SECONDS = 90 * 24 * 60 * 60
export const NOTIFICATION_WORKER_CONCURRENCY = 10
export const MAX_DEVICES_PER_USER = 10
export const NOTIFICATION_ENQUEUE_TIMEOUT_MS = 2_000

export const NOTIFICATION_RESILIENCE = {
  JOB_ATTEMPTS: 5,
  JOB_BACKOFF_DELAY_MS: 5_000,
  MAX_CIRCUIT_DELAY_MS: 5 * 60_000
} as const

export const NOTIFICATION_JOB_OPTIONS = {
  attempts: NOTIFICATION_RESILIENCE.JOB_ATTEMPTS,
  backoff: { type: 'exponential', delay: NOTIFICATION_RESILIENCE.JOB_BACKOFF_DELAY_MS }
} as const

export const NOTIFICATION_JOB_PRIORITY = {
  OTP: 1,
  DEFAULT: 5
} as const

export const NOTIFICATION_KEEP_FAILED_JOBS = 500

export const NOTIFICATION_PROVIDER = {
  BREVO: 'Brevo',
  SMTP: 'SMTP',
  FCM: 'FCM'
} as const

export const MAIL_PROVIDER = {
  BREVO: 'brevo',
  SMTP: 'smtp'
} as const

/** On these ports TLS starts with the connection; on the others STARTTLS upgrades it. 2465 is the second one of Resend. */
export const IMPLICIT_TLS_PORTS: ReadonlySet<number> = new Set([465, 2465])

export const FCM_APP_NAME = 'speprove-fcm'
export const WEB_PUSH_ICON_PATH = '/notification-icon.png'

export const FCM_DEAD_FID_ERROR_CODES: ReadonlySet<string> = new Set([
  'messaging/installation-id-not-registered',
  'messaging/registration-token-not-registered'
])

export const FCM_RETRYABLE_ERROR_CODES: ReadonlySet<string> = new Set([
  'messaging/server-unavailable',
  'messaging/internal-error',
  'messaging/message-rate-exceeded',
  'messaging/device-message-rate-exceeded',
  'messaging/unknown-error',
  'app/network-error',
  'app/network-timeout'
])
