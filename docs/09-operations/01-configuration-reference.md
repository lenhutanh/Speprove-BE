# Configuration Reference

Every environment variable of the backend. The source of truth is the Zod schema in `src/config/env.config.ts`; `.env.example` lists the same names. The application stops at boot when a required variable is missing or malformed. A value is never written in a document: this table gives names, defaults and meaning only.

## 1. How Configuration Works

1.1. `env.config.ts` validates `process.env` once at startup and exports `env`. Modules read `env`, never `process.env`.
1.2. In `NODE_ENV=test` the third-party keys are optional and get placeholders, so the test suite runs without secrets.
1.3. A new variable is added to the schema and to `.env.example` in the same change ([coding standards](../07-development-guides/01-coding-standards.md), section 6).

## 2. Application

| Variable | Required | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `NODE_ENV` | no | `development` | `development`, `production` or `test`. Production forces `APP_HOST` to `0.0.0.0` and enables `secure` cookies |
| `APP_NAME` | yes | | Application name |
| `APP_URL` | yes | | Public URL of the frontend (a valid URL) |
| `APP_HOST` | no | `localhost` | Bind address |
| `APP_PORT` | no | `5000` | Port. The Docker image sets `8017` |
| `PORT` | no | | When set, overrides `APP_PORT` (platforms that inject a port) |
| `CORS_ORIGINS` | no | `http://localhost:3000` | Comma-separated list of allowed origins. A request from another origin is refused with 403 |
| `TRUST_PROXY` | no | `0` | Number of reverse proxies in front of the app (`trust proxy`); set it when behind a load balancer so rate limiting sees the client IP |
| `AUTHOR` | no | empty | Not read by any module since Swagger was removed; to be deleted |
| `LOG_LEVEL` | no | `info` | `error`, `warn`, `info`, `http` or `debug` |

## 3. Timeouts

| Variable | Default | Used by |
| :--- | :--- | :--- |
| `HTTP_TIMEOUT_MS` | `30000` | LiveKit, PayOS, the Azure audio download |
| `AI_TIMEOUT_MS` | `60000` | Timeout of each Groq speech to text, Groq LLM and Azure pronunciation call (the resilience client of each adapter) |
| `SHUTDOWN_TIMEOUT_MS` | `15000` | Upper bound of the graceful shutdown before the process exits |

3.1. Scoring and reconciliation (`env.SCORING`, `env.RECONCILE` in `src/config/env.config.ts`; all optional):

| Variable | Default | Meaning |
| :--- | :--- | :--- |
| `SCORING_CONCURRENCY` | `1` | Jobs the scoring worker runs at once |
| `SCORING_RATE_MAX`, `SCORING_RATE_DURATION_MS` | unset | When both are set, the scoring worker is limited to that many jobs per window |
| `RECONCILE_INTERVAL_MS` | `60000` | Period of the `practice:reconcile` job |
| `RECONCILE_PENDING_AFTER_MS` | `300000` | A `PENDING` attempt older than this is submitted again |
| `RECONCILE_SCORING_AFTER_MS` | `900000` | A `SCORING` attempt older than this is failed as `STAGE_TIMEOUT` and refunded. Keep it above the worst case of one scoring (3 stages × 2 tries × `AI_TIMEOUT_MS` plus the queue backoff, about 374 s with the defaults): `PracticeProducer.scheduleReconcile` logs a warning at start when it is not |
| `RECONCILE_MAX_TRIES` | `3` | Submissions of a lost attempt before it fails as `JOB_LOST` and is refunded |
| `RECONCILE_PAGE_SIZE` | `50` | Documents each reconciler rule reads per run |

## 4. MongoDB

| Variable | Required | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `MONGODB_URI` | yes | | Connection string. Must point to a replica set (transactions) |
| `DATABASE_NAME` | yes | | Database name. One database per environment |
| `MONGO_MAX_POOL_SIZE` | no | `20` | Connection pool size |
| `MONGO_SERVER_SELECTION_TIMEOUT_MS` | no | `10000` | Time to wait for a server before failing |

## 5. Redis

| Variable | Required | Default | Meaning |
| :--- | :--- | :--- | :--- |
| `REDIS_URL` | no | | `redis://` or `rediss://` (TLS). **Takes precedence** over the three variables below |
| `REDIS_HOST` | no | `127.0.0.1` | Host |
| `REDIS_PORT` | no | `6379` | Port |
| `REDIS_PASSWORD` | no | empty | Password |

## 6. Authentication

| Variable | Required | Meaning |
| :--- | :--- | :--- |
| `ACCESS_TOKEN_SECRET_SIGNATURE` | yes, at least 32 characters | Signs access tokens |
| `REFRESH_TOKEN_SECRET_SIGNATURE` | yes, at least 32 characters | Signs refresh tokens. Different from the access secret |
| `ACCESS_TOKEN_LIFE` | yes | Lifetime of the access token (for example `15m`) |
| `REFRESH_TOKEN_LIFE` | yes | Lifetime of the refresh token and of the session (for example `7d`) |
| `ACCESS_TOKEN_COOKIE_LIFE` | yes | Lifetime of the access-token cookie |

6.1. The details of the flow are in [authentication](../03-architecture/02-authentication.md).

## 7. Third-Party Services

Required in every environment except `test`.

| Service | Variables | Used for |
| :--- | :--- | :--- |
| Email | `SENDER_EMAIL`, `SENDER_NAME`, `BREVO_API_KEY`; optional `MAIL_PROVIDER` (`brevo` \| `smtp`, default `brevo`); required when `MAIL_PROVIDER=smtp`: `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`; optional `SMTP_PORT` (default 587) | OTP email. `smtp` works with any service, for example Resend (`smtp.resend.com`, user `resend`, an API key as password). `SENDER_EMAIL` must belong to a domain that the chosen service has verified, so change it together with `MAIL_PROVIDER`. TLS is always required: on 465 and 2465 from the start, on other ports through STARTTLS. Use 2587 when the host blocks 587 |
| Object storage (S3-compatible: Cloudflare R2, SeaweedFS, AWS S3) | `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_BASE_URL`; optional `STORAGE_ENDPOINT`, `STORAGE_PUBLIC_ENDPOINT`, `STORAGE_REGION` (default `auto`), `STORAGE_FORCE_PATH_STYLE` (default `true`), `STORAGE_BUCKET_QUARANTINE`, `STORAGE_BUCKET_PRIVATE`, `STORAGE_BUCKET_PUBLIC`, `STORAGE_PRESIGN_PUT_TTL_SEC` (default 300), `STORAGE_PRESIGN_GET_TTL_SEC` (default 900), `STORAGE_TIMEOUT_MS` (default 10000) | Uploaded and generated files. In production `STORAGE_PUBLIC_BASE_URL` is a custom domain on the public bucket: `r2.dev` is rate-limited and not cached by the CDN |
| Groq | `GROQ_API_KEY`; optional `GROQ_STT_MODEL` (default `whisper-large-v3-turbo`) | Speech to text and the fallback text-only scoring LLM |
| Google Gemini (Audio-Native Judge) | `JUDGE_PROVIDER` (`groq` \| `gemini`, default `groq`); required when `JUDGE_PROVIDER=gemini`: `GEMINI_API_KEY`; optional `GEMINI_MODEL` (default `gemini-3.5-flash-lite`), `GEMINI_THINKING_LEVEL` (`MINIMAL` \| `LOW` \| `MEDIUM` \| `HIGH`, default `LOW`), `GEMINI_TIMEOUT_MS` (default `60000`) | Audio-native Stage 4 IELTS Speaking judge (use Paid Tier in production for zero-training DPA and high RPM) |
| Azure Speech | `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Pronunciation assessment |
| PayOS | `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, `PAYOS_TIMEOUT_MS` (default 5000) | Payment creation, webhook signature and the status check. A slow PayOS does not hold a request or a job longer than the timeout |
| Google | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Sign in with Google |
| LiveKit | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | Voice rooms. Optional: without them the voice-room features fail when used |
| Firebase (FCM) | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Push notifications (`ANDROID` and `WEB`). Optional: without them `FcmPushProvider` acts as a safe no-op |
| Notification | `NOTIFICATION_PROVIDER_TIMEOUT_MS` (default 10000) | Timeout for email and FCM push provider calls |
| Audio Quality Gate & Analyzer (`speprove-analyzer`) | `AUDIO_GATE_ENABLED` (default `true` in production, `false` otherwise), `PRONUNCIATION_PROVIDER` (`azure` \| `gop`, default `azure`); required when `AUDIO_GATE_ENABLED=true` or `PRONUNCIATION_PROVIDER=gop`: `ANALYZER_URL`, `ANALYZER_JWT_PRIVATE_KEY` (EC P-256 PEM), `ANALYZER_JWT_KEY_ID`, `ANALYZER_JWT_ISSUER`, `ANALYZER_JWT_AUDIENCE` | Internal VAD audio quality gate (`POST /v1/vad`), acoustic/prosodic speech features (`POST /v1/speech-features`), and self-hosted GOP pronunciation assessment (`POST /v1/pronunciation`) |

## 8. Per Environment

| Environment | Rules |
| :--- | :--- |
| Local | Values in `.env` (ignored by Git). Cloud MongoDB and Redis are fine |
| Test | Set by `vitest.config.mts`; no real services |
| Staging, production | Values come from the platform's secret store (GitHub Environments or the host), never from a file in the repository. One database and one account per environment. `NODE_ENV=production`, `TRUST_PROXY` set to the number of proxies, `CORS_ORIGINS` set to the frontend origin |

8.1. Secrets are rotated when a person who knew them leaves or when one appears in a log, a commit or a screenshot. A leaked key is revoked first, then removed from history.
