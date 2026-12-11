# Core Runtime: Requirements (Backend)

> Repository: `speprove-be`. Branch: `refactor/core-runtime`, based on `refactor/core-persistence`.
> Scope: the runtime, error handling, write safety, query timeout, index sync, typed populate, and core Redis/Queue resilience items split out of `core-persistence` (backlog row 11b) plus the core Redis/Queue items from row 15.
> Status: **Step 1: Requirements (approved 2026-12-08)**.

---

## 1. Goal

Harden the shared runtime layer (`core/errors`, `core/middlewares`, `core/http`, `core/logging`, `core/persistence`, `core/redis`, `core/queue`) so that:

- every HTTP response carries a consistent error code, HTTP status, and `requestId`, without leaking internal details;
- bulk writes, deletes, and slow database queries have explicit safety guards;
- Redis and BullMQ fail fast on the HTTP path, log worker errors, and isolate keys per environment.

## 2. Current Defects Addressed

- **D5:** `updateMany` returns only `modifiedCount`, hiding the difference between "nothing matched" and "matched but unchanged".
- **D12:** `updateBodySchema` marks `params.id` optional.
- **D14, D20:** `errorMiddleware` echoes duplicated values, crashes on `bulkWrite` duplicate errors without `keyPattern`, returns `500` for malformed JSON or oversized payloads, and returns `400` with raw Mongoose text for `ValidationError`.
- **D15:** Success responses omit `requestId` while error responses include it.
- **D18:** `updateMany` and `hardDeleteMany` accept an empty filter `{}`.
- **D19, D21:** Queries and aggregations have no `maxTimeMS`; DB timeout (code 50) or unreachable DB returns `500 SYS_001` instead of `503 SYS_004`.
- **D22:** 142 of 173 `new AppError(` calls pass a status without an `errorCode` (including `authMiddleware.hasPermission`), returning `SYS_001` on 4xx responses.
- **Logging & soft delete:** `sanitize.ts` drops `Error.cause`; `softDelete(id)` does not set `deletedBy`; `validateMiddleware` strips unknown keys silently; 4xx errors are not logged with their `errorCode`.
- **Core Redis & Queue:** `BaseConsumer` has no `error` listener; `getRedisOptions` sets `maxRetriesPerRequest: null` for every client (hanging HTTP `queue.add()` calls when Redis is down); Redis and BullMQ keys have no environment/app prefix.

## 3. Acceptance Criteria

- **AC1 (Error Catalog & `AppError`):** `ErrorCode` is an interface `{ readonly code: string; readonly status: number; readonly message: string }`. Every entry of `ERROR_CODES` satisfies `ErrorCode` (`as const`), using `StatusCodes.*`, including `SERVICE_UNAVAILABLE` (`SYS_004`, 503). `AppError(error, message?, { errors?, cause? })` defaults to `error.message` and allows overriding `message` only (no raw status argument). All 173 call sites and `hasPermission` use `ERROR_CODES.*`.
- **AC2 (HTTP Error, Success & Logging):** `errorMiddleware` maps malformed JSON to `400 REQ_002`, body too large to `413 REQ_003`, duplicate key (including `bulkWrite`) to `409 RES_002` with field names only, DB timeout / unreachable DB to `503 SYS_004`, and Mongoose `ValidationError` / `CastError` to generic `500 SYS_001`. 4xx errors log at `warn` (`method`, `path`, `status`, `code`, `message`, no stack); 5xx errors log at `error` with `cause` serialized by `sanitize.ts`. Success responses (`success`, `successNoData`, `page`) include `requestId`. `validateMiddleware` logs stripped write-body keys at `warn`.
- **AC3 (Safe Writes, Soft Delete & Validation):** `updateMany` returns `{ matched, modified }`; `updateMany` and `hardDeleteMany` throw on an empty filter; `softDelete(id)` sets both `deletedAt` and `deletedBy`; `updateBodySchema` requires `params.id`. The 5 `any` warnings in `base.repository.ts` are removed.
- **AC4 (DB Timeout & Index Sync):** `maxTimeMS` (`DB_QUERY_TIMEOUT_MS`) applies to Mongoose queries and repository aggregations; a timed-out query answers `503 SYS_004`. `autoIndex` follows `DB_AUTO_INDEX`; `pnpm db:sync-indexes` runs `syncIndexes()` across all models and prints results.
- **AC5 (Typed Populate):** Repository read methods support typed populated paths (`populate<Paths>()`) so mappers read populated references without `as any`.
- **AC6 (Redis & Queue Resilience):** `BaseConsumer` logs worker `error` events; `Worker` keeps `maxRetriesPerRequest: null` while `Queue` and HTTP Redis clients fail fast; Redis keys and BullMQ queues use an environment/app prefix from config.
- **AC7 (Verification):** Automated tests cover AC1–AC6 (`src/core/middlewares/error.middleware.test.ts`, `timeout.test.ts`, `repository.test.ts`, `base.validation.test.ts`). `pnpm build`, `pnpm lint`, `pnpm deps`, and `pnpm test` pass.

## 4. Client-Visible Changes

- Success responses gain `requestId` (additive; no field removed).
- Malformed JSON (`400 REQ_002`), oversized payload (`413 REQ_003`), duplicate key (`409 RES_002`, no echoed value), DB timeout/unreachable (`503 SYS_004`), and 142 `AppError` 4xx responses now return their specific `errorCode` instead of `SYS_001`. Existing codes read by the frontend (`BUS_003`, `AUTH_*`) do not change.
