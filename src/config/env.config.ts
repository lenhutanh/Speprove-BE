import 'dotenv/config'
import { z } from 'zod'
import { StringValue } from 'ms'

const isTest = process.env.NODE_ENV === 'test'

// Third-party keys are required everywhere except in tests, where they get placeholders
const external = isTest ? z.string().default('test-placeholder') : z.string()
const externalEmail = isTest ? z.string().email().default('test@example.com') : z.string().email()

const envSchema = z
  .object({
    APP_NAME: z.string(),
    APP_URL: z.string().url(),
    MONGODB_URI: z.string().url(),
    DATABASE_NAME: z.string(),
    MONGO_MAX_POOL_SIZE: z.coerce.number().int().positive().default(20),
    MONGO_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
    DB_QUERY_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
    DB_AUTO_INDEX: z.stringbool().optional(),
    APP_HOST: z.string().default('localhost'),
    APP_PORT: z.coerce.number().int().positive().default(5000),
    PORT: z.preprocess((val) => (val ? Number(val) : undefined), z.number().optional()),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),
    HTTP_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
    AI_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
    SCORING_CONCURRENCY: z.coerce.number().int().min(1).default(1),
    SCORING_RATE_MAX: z.coerce.number().int().positive().optional(),
    SCORING_RATE_DURATION_MS: z.coerce.number().int().positive().optional(),
    PRONUNCIATION_PROVIDER: z.enum(['azure', 'gop']).default('azure'),
    GROQ_STT_MODEL: z.string().min(1).default('whisper-large-v3-turbo'),
    JUDGE_PROVIDER: z.enum(['groq', 'gemini']).default('groq'),
    GEMINI_API_KEY: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional()),
    GEMINI_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
    GEMINI_THINKING_LEVEL: z.enum(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH']).default('LOW'),
    GEMINI_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    RECONCILE_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
    RECONCILE_PENDING_AFTER_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(5 * 60_000),
    RECONCILE_SCORING_AFTER_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60_000),
    RECONCILE_MAX_TRIES: z.coerce.number().int().min(1).default(3),
    RECONCILE_PAGE_SIZE: z.coerce.number().int().min(1).default(50),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    AUTHOR: z.string().default(''),

    // Auth
    ACCESS_TOKEN_SECRET_SIGNATURE: z.string().min(32),
    ACCESS_TOKEN_LIFE: z.custom<StringValue>(),
    REFRESH_TOKEN_SECRET_SIGNATURE: z.string().min(32),
    REFRESH_TOKEN_LIFE: z.custom<StringValue>(),
    ACCESS_TOKEN_COOKIE_LIFE: z.custom<StringValue>(),

    // Redis
    REDIS_HOST: z.string().default('127.0.0.1'),
    REDIS_PORT: z.coerce.number().int().positive().default(6379),
    REDIS_PASSWORD: z.string().default(''),
    REDIS_URL: z.string().optional(),
    REDIS_KEY_PREFIX: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional()),

    // Mail
    MAIL_PROVIDER: z.enum(['brevo', 'smtp']).default('brevo'),
    BREVO_API_KEY: external,
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().default(587),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SENDER_EMAIL: externalEmail,
    SENDER_NAME: external,

    // Azure
    AZURE_SPEECH_KEY: external,
    AZURE_SPEECH_REGION: external,

    // LOG_LEVEL
    LOG_LEVEL: z.enum(['error', 'warn', 'info', 'http', 'debug']).default('info'),

    // Groq
    GROQ_API_KEY: external,

    // PayOS
    PAYOS_CLIENT_ID: external,
    PAYOS_API_KEY: external,
    PAYOS_CHECKSUM_KEY: external,
    PAYOS_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),

    // Google
    GOOGLE_CLIENT_ID: external,
    GOOGLE_CLIENT_SECRET: external,
    GOOGLE_REDIRECT_URI: external,

    // LiveKit
    LIVEKIT_URL: z.string().optional(),
    LIVEKIT_API_KEY: z.string().optional(),
    LIVEKIT_API_SECRET: z.string().optional(),

    FIREBASE_PROJECT_ID: z.string().optional(),
    FIREBASE_CLIENT_EMAIL: z.string().optional(),
    FIREBASE_PRIVATE_KEY: z.string().optional(),

    NOTIFICATION_PROVIDER_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

    // Object Storage (S3-compatible: R2 / SeaweedFS / AWS S3)
    STORAGE_ENDPOINT: z.preprocess((val) => (val === '' ? undefined : val), z.string().url().optional()),
    STORAGE_PUBLIC_ENDPOINT: z.preprocess((val) => (val === '' ? undefined : val), z.string().url().optional()),
    STORAGE_REGION: z.string().default('auto'),
    STORAGE_FORCE_PATH_STYLE: z.stringbool().default(true),
    STORAGE_ACCESS_KEY: external,
    STORAGE_SECRET_KEY: external,
    STORAGE_PUBLIC_BASE_URL: external,
    STORAGE_BUCKET_QUARANTINE: z.string().default('speprove-quarantine'),
    STORAGE_BUCKET_PRIVATE: z.string().default('speprove-private'),
    STORAGE_BUCKET_PUBLIC: z.string().default('speprove-public'),
    STORAGE_PRESIGN_PUT_TTL_SEC: z.coerce.number().int().positive().default(300),
    STORAGE_PRESIGN_GET_TTL_SEC: z.coerce.number().int().positive().default(900),
    STORAGE_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),

    AUDIO_GATE_ENABLED: z.stringbool().optional(),
    ANALYZER_URL: z.preprocess((val) => (val === '' ? undefined : val), z.string().url().optional()),
    ANALYZER_JWT_PRIVATE_KEY: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional()),
    ANALYZER_JWT_KEY_ID: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional()),
    ANALYZER_JWT_ISSUER: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional()),
    ANALYZER_JWT_AUDIENCE: z.preprocess((val) => (val === '' ? undefined : val), z.string().min(1).optional())
  })
  .superRefine((data, ctx) => {
    if (data.MAIL_PROVIDER !== 'smtp') return
    for (const field of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD'] as const) {
      if (!data[field]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `${field} is required when MAIL_PROVIDER is smtp`
        })
      }
    }
  })
  .superRefine((data, ctx) => {
    const gateEnabled = data.AUDIO_GATE_ENABLED ?? data.NODE_ENV === 'production'
    const needsAnalyzer = gateEnabled || data.PRONUNCIATION_PROVIDER === 'gop'
    if (!needsAnalyzer || isTest) return
    const requiredFields = [
      'ANALYZER_URL',
      'ANALYZER_JWT_PRIVATE_KEY',
      'ANALYZER_JWT_KEY_ID',
      'ANALYZER_JWT_ISSUER',
      'ANALYZER_JWT_AUDIENCE'
    ] as const
    for (const field of requiredFields) {
      if (!data[field]) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [field],
          message: `${field} is required when AUDIO_GATE_ENABLED is true or PRONUNCIATION_PROVIDER is gop`
        })
      }
    }
  })
  .superRefine((data, ctx) => {
    if (data.JUDGE_PROVIDER !== 'gemini' || isTest) return
    if (!data.GEMINI_API_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['GEMINI_API_KEY'],
        message: 'GEMINI_API_KEY is required when JUDGE_PROVIDER is gemini'
      })
    }
  })

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format())
  process.exit(1)
}

export const env = {
  ...parsed.data,
  APP_HOST: parsed.data.NODE_ENV === 'production' ? '0.0.0.0' : parsed.data.APP_HOST,
  APP_PORT: parsed.data.PORT ?? parsed.data.APP_PORT,
  CORS_ORIGINS: parsed.data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  DB: {
    QUERY_TIMEOUT_MS: parsed.data.DB_QUERY_TIMEOUT_MS,
    AUTO_INDEX: parsed.data.DB_AUTO_INDEX ?? parsed.data.NODE_ENV !== 'production'
  },
  REDIS: {
    HOST: parsed.data.REDIS_HOST,
    PORT: parsed.data.REDIS_PORT,
    PASSWORD: parsed.data.REDIS_PASSWORD,
    URL: parsed.data.REDIS_URL,
    KEY_PREFIX: parsed.data.REDIS_KEY_PREFIX ?? `speprove:${parsed.data.NODE_ENV}`
  },
  MAIL: {
    PROVIDER: parsed.data.MAIL_PROVIDER,
    BREVO_API_KEY: parsed.data.BREVO_API_KEY,
    SMTP: {
      HOST: parsed.data.SMTP_HOST || '',
      PORT: parsed.data.SMTP_PORT,
      USER: parsed.data.SMTP_USER || '',
      PASSWORD: parsed.data.SMTP_PASSWORD || ''
    },
    SENDER_EMAIL: parsed.data.SENDER_EMAIL,
    SENDER_NAME: parsed.data.SENDER_NAME
  },
  LIVEKIT: {
    URL: parsed.data.LIVEKIT_URL || '',
    API_KEY: parsed.data.LIVEKIT_API_KEY || '',
    API_SECRET: parsed.data.LIVEKIT_API_SECRET || ''
  },
  FIREBASE: {
    PROJECT_ID: parsed.data.FIREBASE_PROJECT_ID || '',
    CLIENT_EMAIL: parsed.data.FIREBASE_CLIENT_EMAIL || '',
    PRIVATE_KEY: (parsed.data.FIREBASE_PRIVATE_KEY || '').replace(/\\n/g, '\n')
  },
  SCORING: {
    CONCURRENCY: parsed.data.SCORING_CONCURRENCY,
    RATE_MAX: parsed.data.SCORING_RATE_MAX,
    RATE_DURATION_MS: parsed.data.SCORING_RATE_DURATION_MS,
    PRONUNCIATION_PROVIDER: parsed.data.PRONUNCIATION_PROVIDER,
    STT_MODEL: parsed.data.GROQ_STT_MODEL,
    JUDGE_PROVIDER: parsed.data.JUDGE_PROVIDER
  },
  GEMINI: {
    API_KEY: parsed.data.GEMINI_API_KEY || '',
    MODEL: parsed.data.GEMINI_MODEL,
    THINKING_LEVEL: parsed.data.GEMINI_THINKING_LEVEL,
    TIMEOUT_MS: parsed.data.GEMINI_TIMEOUT_MS
  },
  RECONCILE: {
    INTERVAL_MS: parsed.data.RECONCILE_INTERVAL_MS,
    PENDING_AFTER_MS: parsed.data.RECONCILE_PENDING_AFTER_MS,
    SCORING_AFTER_MS: parsed.data.RECONCILE_SCORING_AFTER_MS,
    MAX_TRIES: parsed.data.RECONCILE_MAX_TRIES,
    PAGE_SIZE: parsed.data.RECONCILE_PAGE_SIZE
  },
  NOTIFICATION: {
    PROVIDER_TIMEOUT_MS: parsed.data.NOTIFICATION_PROVIDER_TIMEOUT_MS
  },
  STORAGE: {
    ENDPOINT: parsed.data.STORAGE_ENDPOINT,
    PUBLIC_ENDPOINT: parsed.data.STORAGE_PUBLIC_ENDPOINT ?? parsed.data.STORAGE_ENDPOINT,
    REGION: parsed.data.STORAGE_REGION,
    FORCE_PATH_STYLE: parsed.data.STORAGE_FORCE_PATH_STYLE,
    ACCESS_KEY: parsed.data.STORAGE_ACCESS_KEY,
    SECRET_KEY: parsed.data.STORAGE_SECRET_KEY,
    PUBLIC_BASE_URL: parsed.data.STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, ''),
    BUCKETS: {
      QUARANTINE: parsed.data.STORAGE_BUCKET_QUARANTINE,
      PRIVATE: parsed.data.STORAGE_BUCKET_PRIVATE,
      PUBLIC: parsed.data.STORAGE_BUCKET_PUBLIC
    },
    PRESIGN_PUT_TTL_SEC: parsed.data.STORAGE_PRESIGN_PUT_TTL_SEC,
    PRESIGN_GET_TTL_SEC: parsed.data.STORAGE_PRESIGN_GET_TTL_SEC,
    TIMEOUT_MS: parsed.data.STORAGE_TIMEOUT_MS
  },
  AUDIO_GATE: {
    ENABLED: parsed.data.AUDIO_GATE_ENABLED ?? parsed.data.NODE_ENV === 'production',
    ANALYZER_URL: (parsed.data.ANALYZER_URL || '').replace(/\/+$/, ''),
    JWT_PRIVATE_KEY: (parsed.data.ANALYZER_JWT_PRIVATE_KEY || '').replace(/\\n/g, '\n'),
    JWT_KEY_ID: parsed.data.ANALYZER_JWT_KEY_ID || '',
    JWT_ISSUER: parsed.data.ANALYZER_JWT_ISSUER || '',
    JWT_AUDIENCE: parsed.data.ANALYZER_JWT_AUDIENCE || ''
  }
}
