# Core Runtime: Design (Backend)

> Repository: `speprove-be`. Branch: `refactor/core-runtime`. Requirements: [requirements.md](./requirements.md).
> Status: **Step 2: Design (approved 2026-12-08)**.

---

## 1. Error Catalog and `AppError` (AC1)

### 1.1. `ErrorCode` Interface and `ERROR_CODES`

```ts
// src/core/errors/error.constants.ts
import { StatusCodes } from 'http-status-codes'

export interface ErrorCode {
  readonly code: string
  readonly status: number
  readonly message: string
}

export const ERROR_CODES = {
  INTERNAL_SERVER_ERROR: { code: 'SYS_001', status: StatusCodes.INTERNAL_SERVER_ERROR, message: 'Internal server error' },
  SERVICE_UNAVAILABLE: { code: 'SYS_004', status: StatusCodes.SERVICE_UNAVAILABLE, message: 'Service temporarily unavailable' },
  BAD_REQUEST: { code: 'REQ_002', status: StatusCodes.BAD_REQUEST, message: 'Bad request' },
  NOT_FOUND: { code: 'RES_001', status: StatusCodes.NOT_FOUND, message: 'Resource not found' }
  // ...every existing entry with its StatusCodes.* and default message
} as const satisfies Record<string, ErrorCode>
```

- Using `interface ErrorCode` lets modules later define their own module-scoped error objects (e.g., `BILLING_ERRORS`) without growing `core/errors/error.constants.ts`.
- All existing code strings stay unchanged; only `SERVICE_UNAVAILABLE` (`SYS_004`, 503) is added.

### 1.2. `AppError`

```ts
// src/core/errors/app.error.ts
export class AppError extends Error {
  readonly code: string
  readonly statusCode: number
  readonly errors?: Record<string, string>

  constructor(
    error: ErrorCode,
    message?: string,
    options?: { errors?: Record<string, string>; cause?: unknown }
  ) {
    super(message ?? error.message, { cause: options?.cause })
    this.name = 'AppError'
    this.code = error.code
    this.statusCode = error.status
    this.errors = options?.errors
  }
}
```

- No `statusCode` parameter: callers cannot pair a 4xx status with `SYS_001`.
- `message` is optional and defaults to `error.message`; callers override it when context helps (e.g., `'Attempt not found'`).
- Unused `isOperational` is removed; `cause` uses standard ES2022 `ErrorOptions`.

## 2. HTTP Error Middleware, Responses, and Logging (AC2)

### 2.1. `errorMiddleware`

Two small functions: `toAppError(err)` and one render step.

| Incoming error | Mapped `AppError` | Log level |
| :--- | :--- | :--- |
| `AppError` | itself | `warn` (4xx, no stack) / `error` (5xx, with `cause`) |
| `ZodError` | `422 REQ_001` with `errors` field map | `warn` (no stack) |
| Duplicate key (`code === 11000`, incl. `bulkWrite`) | `409 RES_002` with field names only, no values | `warn` (no stack) |
| Malformed JSON (`err.type === 'entity.parse.failed'`) | `400 REQ_002` | `warn` (no stack) |
| Oversized body (`err.type === 'entity.too.large'`) | `413 REQ_003` | `warn` (no stack) |
| `maxTimeMS` (`code === 50`) / DB network / server selection | `503 SYS_004` with `{ cause: err }` | `error` (with `cause`) |
| Mongoose `ValidationError`, `CastError`, anything else | `500 SYS_001` generic message, `{ cause: err }` | `error` (with `cause`) |

- Why Mongoose `ValidationError` and `CastError` return `500`: every route validates input with Zod first; reaching Mongoose with invalid types or missing fields is a backend bug, not a client error.
- 5xx responses always send the generic message to clients (no stack or internal text leaked in production).

### 2.2. Logging and `requestId`

- `src/core/logging/sanitize.ts`: `serializeError` includes `cause: sanitize(error.cause, depth + 1)` when `error.cause !== undefined` (respecting `MAX_DEPTH`).
- `src/core/http/response-transformer.util.ts`: `success`, `successNoData`, and `page` include `requestId: getRequestId()`.
- `src/core/middlewares/validate.middleware.ts`: for write methods (`POST`, `PUT`, `PATCH`), compares `Object.keys(req.body)` before and after `parseAsync` and logs stripped keys at `warn`.

## 3. Persistence Runtime Safety and Typed Populate (AC3, AC4, AC5)

### 3.1. Safe Writes, Soft Delete, and Validation

- `updateMany(filter, update, options)` returns `{ matched: number; modified: number }` (callers updated in `forecast` and `voice-room`).
- `assertNonEmptyFilter(filter)` throws before running `updateMany` or `hardDeleteMany` when `Object.keys(filter).length === 0`.
- `softDelete(id)` updates `{ deletedAt: new Date(), deletedBy: getActorId() }`.
- `updateBodySchema` in `src/core/persistence/base.validation.ts` makes `params.id` required (`objectIdSchema`, removing `.optional()`).
- Remove the 5 `any` annotations in `src/core/persistence/base.repository.ts` (`getFilter`, `applyOptions`, `aggregate`).

### 3.2. Query Timeout and Index Sync

- `env.config.ts`: add `DB_QUERY_TIMEOUT_MS` (default `10000`) and `DB_AUTO_INDEX` (default `true` in dev/test, `false` in production).
- `database.config.ts`: set `mongoose.set('maxTimeMS', env.DB.QUERY_TIMEOUT_MS)` and `autoIndex: env.DB.AUTO_INDEX` on connect; `BaseRepository.aggregate` attaches `.option({ maxTimeMS: env.DB.QUERY_TIMEOUT_MS })`.
- `src/scripts/sync-indexes.ts` (`pnpm db:sync-indexes`): loads all models, calls `model.syncIndexes()` per model, and prints dropped/created indexes.

### 3.3. Typed Populate Helper

- Add a small runtime + type helper `asPopulated<T>(value): T | null` in `src/core/persistence/entity.util.ts` (backed by `isEntity(value)`, zero Mongoose leakage) so mappers reading populated references drop `as any` without cluttering `BaseRepository` with per-call generics.

## 4. Redis and Queue Resilience (AC6)

- `src/core/queue/base.consumer.ts`: attach `this.worker.on('error', (err) => logger.error(...))` so Redis disconnects are logged instead of silent.
- `src/config/redis.config.ts`: split `getRedisOptions(connectionName, mode?: 'worker' | 'client')` — `'worker'` keeps `maxRetriesPerRequest: null` (required by BullMQ `Worker`), while `'client'` (default for HTTP Redis clients and BullMQ `Queue`) uses `maxRetriesPerRequest: 2` so requests fail fast when Redis is down.
- `src/core/redis/redis-key.util.ts` & `BaseProducer` / `BaseConsumer`: prefix Redis keys and BullMQ queue prefix with `${env.REDIS.KEY_PREFIX}:` (default `speprove:${env.NODE_ENV}`) so environments sharing one Redis instance never collide.
