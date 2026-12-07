# Core Runtime: Tasks (Backend)

> Branch: `refactor/core-runtime` (based on `refactor/core-persistence`).
> Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Status: **Step 3: Tasks (approved 2026-12-08)**.
> Gate after each code task: `pnpm build`, `pnpm test`. Before each commit: `pnpm lint`, `pnpm deps`, Prettier check on changed files. Commits stay local; no attribution trailer.

---

## C1. Spec

- [x] **T1.1.** Commit `docs/specs/core-runtime/{requirements,design,tasks}.md`, remove duplicated sections 3.5 & 4.5 from `docs/specs/core-persistence/design.md` (leave links), and register `core-runtime/` in `docs/layout-and-index.md` (`docs(core-runtime): add spec`).

## C2. Persistence Safety, Timeout, Index Sync, and Typed Populate

- [ ] **T2.1.** Safe writes & soft delete (AC3):
  - `updateMany` returns `{ matched, modified }` (update callers in `forecast` and `voice-room`);
  - `updateMany` and `hardDeleteMany` throw on empty filter `{}`;
  - `softDelete(id)` sets `deletedAt` and `deletedBy`;
  - remove the 5 `any` warnings in `base.repository.ts`;
  - fix D12: `updateBodySchema` requires `params.id`.
  - Add/update tests in `tests/persistence/repository.test.ts` and `tests/unit/base-validation.test.ts`.
- [ ] **T2.2.** Timeout & index sync (AC4):
  - Add `DB_QUERY_TIMEOUT_MS` and `DB_AUTO_INDEX` to `env.config.ts` and `.env.example`;
  - Set `mongoose.set('maxTimeMS', ...)` and `autoIndex` in `database.config.ts`, plus `.option({ maxTimeMS })` in `BaseRepository.aggregate`;
  - Add `src/scripts/sync-indexes.ts` and `"db:sync-indexes"` in `package.json`;
  - Write `tests/persistence/timeout.test.ts` (slow query stopped by small `maxTimeMS` answers `503 SYS_004`).
- [ ] **T2.3.** Typed populate (AC5): add `<P>` generic support on repository read methods and remove `as any` casts on populated fields in mappers.
- [ ] **T2.4.** Commit C2 (`refactor(core-runtime): safe writes, timeout, index sync, typed populate`).

## C3. Error Catalog, HTTP Middleware, and Logging

- [ ] **T3.1.** `ErrorCode` interface, `ERROR_CODES` (`{ code, status, message }` using `StatusCodes.*`, plus `SYS_004`), and `AppError(error, message?, { errors?, cause? })` (AC1).
- [ ] **T3.2.** Rewrite all 173 `new AppError(` call sites across modules + `auth.middleware.ts` (`hasPermission`) to pass `ERROR_CODES.*` (AC1). Verify with grep that no `new AppError(` passes a status number.
- [ ] **T3.3.** Update `error.middleware.ts` (`toAppError` + render, 4xx `warn` without stack, 5xx `error` with `cause`), `sanitize.ts` (serialize `cause`), `response-transformer.util.ts` (`requestId` on success responses), and `validate.middleware.ts` (`warn` on stripped write-body keys) (AC2).
- [ ] **T3.4.** Write `tests/api/errors.test.ts` covering every row of design §2.1, unique catalog codes, and `requestId` on success responses; update `tests/api/response-shape.test.ts` snapshots for `requestId` and specific error codes.
- [ ] **T3.5.** Commit C3 (`refactor(core-runtime): error catalog, middleware, requestId, cause logging`).

## C4. Redis & Queue Resilience and Docs

- [ ] **T4.1.** Redis & Queue resilience (AC6):
  - Add `worker.on('error', ...)` in `BaseConsumer`;
  - Split `getRedisOptions` into `'worker'` (`maxRetriesPerRequest: null`) vs `'client'` (fail-fast) and wire in `BaseConsumer`, `BaseProducer`, `createRedisClient`;
  - Add `REDIS_KEY_PREFIX` (default `speprove:${NODE_ENV}`) in `env.config.ts`, `.env.example`, `buildRedisKey`, and BullMQ `prefix`;
  - Add unit tests for Redis options, key prefixing, and worker error listener.
- [ ] **T4.2.** Update docs: `08-integration-contracts/01-api-conventions.md`, `08-integration-contracts/02-error-codes.md`, `09-operations/01-configuration-reference.md`, `03-architecture/03-data-persistence.md`, `03-architecture/05-queues-and-realtime.md`, `plan/backlog.md`, `plan/technical-debt.md`.
- [ ] **T4.3.** Run full gates (`pnpm build`, `pnpm lint`, `pnpm deps`, `pnpm test`) and commit C4 (`refactor(core-runtime): redis and queue resilience, sync docs`).
