# Core Persistence: Design (Backend)

> Branch: `refactor/core-persistence`. Requirements: [requirements.md](requirements.md) (approved). Status: **Step 2: Design (approved 2026-12-06; revised the same day after a review against the Mongoose 9.13.2 documents)**.
> Scope change (owner, 2026-12-07): this ticket ends with the base schema, the identifiers, the transaction runner and the lists. Moved to `core-runtime`: the error catalog (AC14, 2.3.2, 2.3.3), safe writes and `deletedBy` (AC9 for `deletedBy`, AC11), the time limit (AC19), `db:sync-indexes` and `autoIndex` (part of AC17), typed populate. Moved to the module tickets: the index of each collection (the rest of AC17). AC18 is judged here as "not slower than `main`"; the in-memory `SORT` of the history and of the credit history goes with their indexes. Sections 3.5 (errors), 4.5 (safe writes and time limit) and 6 (indexes) are kept as the design for those tickets. Details and the deleted waiting tests: [tasks.md](tasks.md), before T4.3.
> Every choice below names the observed problem it answers. Numbers come from the harness `tests/perf/data-layer-baseline.test.ts` run on the code of `main`, with 30,000 attempts, 20,000 credit logs and 2,000 rooms; one user owns 12,000 of the attempts.

---

## 1. Approach

1. Tests and the measurement harness come first and run against `main`, so their output is the baseline and each defect D1 to D22 has a test that fails before the change (or a recorded reason).
2. The structure commit moves code without changing behavior: the transaction runner, the id shape, the removal of `session` and `ObjectId` from services.
3. The behavior commit applies the list declarations, the base schema, the new errors and the index changes, and changes only what requirements 2.3 lists.
4. The repository interface keeps Mongoose's `QueryFilter<T>` and `UpdateQuery<T>`; it lives in `core/persistence`, where AC1 allows `mongoose`, and services only pass object literals to it. Own `Filter<T>` and `Patch<T>` types were dropped on 2026-12-06 with the owner: the services use dotted paths (`'analysisMeta.currentStage'`), `$set`, `$unset`, `$inc`, `$setOnInsert` and string or `ObjectId` ids, so an own type would either need deep path types (hard to read) or be `Record<string, unknown>`, weaker than Mongoose's. The design does not claim the database could be swapped by changing one file.

## 2. Baseline (code of `main`)

| Screen | Queries | Main query plan | Examined for rows returned |
| :--- | :--- | :--- | :--- |
| History, page 1 and page 100 | 3 (count, find, files) | `FETCH > SORT > IXSCAN(userId, forecastQuestionId, createdAt)` | 12,000 keys for 12 rows |
| History sorted by score | 3 | `SORT > FETCH > IXSCAN(userId)` | **12,000 documents** for 12 rows |
| Leaderboard | 3 (find, files, accounts) | `SORT > FETCH > IXSCAN(forecastQuestionId, status, isPublic, scores.overall)` | 476 keys for 10 rows |
| Credit history | 2 | `LIMIT > FETCH > IXSCAN(userId, createdAt)` | 12 for 12 |
| Voice room list | 3 | `LIMIT > FETCH > IXSCAN(status, createdAt)` | 12 for 12 |
| Login | 2 (account by email, group) | `EXPRESS_IXSCAN(email)` | 1 for 1 |
| Question detail | 9 (question, 4 populated documents, previous and next with their questions) | previous and next: `SORT > FETCH > IXSCAN(forecastTopicId)` | 5 for 1 |

Findings that shape the design:

- **F1.** The history query has an in-memory `SORT`: the index starts with `(userId, forecastQuestionId, createdAt)`, which cannot serve a sort by `createdAt` when `forecastQuestionId` is not in the filter. The cost grows with the rows of one user. This is the defect that matters; the whole request still takes 5 to 42 ms at this size.
- **F2.** The count of an offset page scans every key of the user (12,000 and 8,000). It is linear, but at this size it is cheap. It is **not** a reason to change a list to cursor paging now (5.5 of the requirements); it is recorded so the decision can be made with a number when the data grows.
- **F3.** `populate` costs one extra query per list, not one per row (Mongoose batches with `$in`). The leaderboard populates `accounts` and `files`: two queries to build 10 rows.
- **F4.** `syncIndexes` fails on `Payment`: `orderCode` is declared both `unique` and as a plain index, with the same name. This is a real defect of 2.1.12, not only noise.
- **F5.** Login reads two documents through unique indexes and is fast. The question detail makes 9 queries: one per populated reference, and two reads plus two populates for the previous and next question; each is small (at most 5 documents examined), so the cost is the number of round trips, not a plan. It is listed for the `content` ticket (one read for the navigation instead of four).

## 3. Review of each generic: keep, change, remove

### 3.1. `BaseRepository`

| Member | Decision | Reason |
| :--- | :--- | :--- |
| `findById`, `findOne` | keep; take `string` ids and the existing `QueryOptions` (`select`, `populate`) | used everywhere |
| `findMany` | keep; `limit` is required; above `MAX_READ` (500) it throws instead of cutting the result | D17 |
| `paginate` | replaced by `list` | 2.2.5 |
| `count` | keep | 2 callers (vocabulary extraction), plus the total of `list` |
| `exists`, `createMany`, `hardDeleteById` | remove | no caller |
| `create` | keep; returns the same shape as reads (`id`, no virtuals) | D2 |
| `updateById`, `updateOne` | keep; drop `context: 'query'` (Mongoose 9 always uses the query as `this`); always `$inc` the version | D6, AC7 |
| `updateMany` | keep; returns `{ matched, modified }`; refuses `{}` | D5, D18 |
| `softDeleteById` | renamed `softDelete(id)`; sets `deletedAt` and `deletedBy` | 2.2.10; 3 callers, all by id |
| `restoreById` | remove (7.4, decided) | no caller |
| `hardDeleteMany(filter)` | keep the name (it deletes by filter, the `Many` says so); refuses `{}` | D18; 4 callers, all by filter, in `content`, which may replace them with `softDelete` |
| `bulkWrite` | keep; casts nothing (Mongoose does), adds audit to updates | AC8 |
| `aggregatePaginate` | removed from the base; the two callers build their pipeline and call `list`-style helper `paginateAggregate` in their own repository | D4; only 2 callers, both in `content` |
| `withTransaction` | removed; replaced by `ITransactionRunner` | 2.2.9 |

No own filter or update types (approach 4). `Page<T>` (today's `PaginatedResult`) and `CursorPage<T>` come in commit 4 with `list` and the cursor, which are their first callers (AC16); `QueryOptions` keeps its name until then.

Results are plain objects. `lean()` gives no virtuals, so no `id`; its `transform` option works in 9.12.3 but is not documented, so it is not used. Instead, one function `toEntity(doc)` in the base repository maps the result (`_id` becomes `id`; every other `ObjectId` at any depth becomes its hex string, as Mongoose's documented `toObject({ flattenObjectIds: true })` does for a hydrated document, which `lean()` does not offer; the type is Mongoose's `ObjectIdToString` with `FlattenMaps`; `version` stays, the mappers decide what the API shows), and the `populate` option of the repository always passes `populate()`'s documented `transform` with the same function, so a populated document has `id` too and a dangling reference stays `null` (probe). A child schema gets `_id: false` only where neither the backend nor the frontend reads the element's id (checked by a grep for each schema); elsewhere the element keeps its `_id` and its mapper reads it. Services and mappers never see `_id` at the top level or in a populated document.

Found while moving the modules (T3.3): a bson `ObjectId` has an `_id` getter that returns itself and an `id` getter that returns its bytes, so neither `'_id' in value` nor `'id' in value` tells a populated reference from a bare id; the old checks treated a bare id as populated (the practice history answered `question: {}`). `isEntity(value)` checks for an object whose `id` is a string. Aggregation rows are mapped with `toEntity` in the repository, the `$lookup` documents too. `create` takes `CreateInput<T>`, where a reference may be a string, because Mongoose casts it.

### 3.2. `QueryBuilder`

It is replaced, not patched. Today every service builds a filter and an options object, then hands both to the repository, which is the reason lists are written five ways. After the change:

- A service calls `repository.list(config, query, where)`; it never builds sort, skip or limit.
- A one-off read passes a filter literal (`QueryFilter<T>`).
- Removed: the whole class, `castValue`, `applyFilters`, the suffix operators, `FieldPath` (D7 to D10). The frontend was checked: it does not send `_ne`, `_in`, `_nin`, `_lte`, `_exists`, `_gt`, `_lt`, `_gte` (7.2 is closed) and sends numeric `status` only for the attempt (0 to 3), which stays numeric until the `practice` ticket.
- `search` keeps today's behavior: an escaped, case-insensitive "contains" over the `searchable` fields of the list (6 lists use it). It is not changed to a prefix search, which would change what users find. No index can serve a case-insensitive `$regex` (MongoDB documents), so a search runs only after the indexed part of the filter (the owner's `where`, a status) or on a small catalog; the harness shows its plan. A list whose search becomes slow gets a normalized field in its module ticket (`vocabularysuggestion` already has `normalizedText`).

### 3.3. `base.validation.ts`

`BASE_QUERY_FIELDS` is replaced by what `defineList` generates; `createSchema`, `updateSchema`, `querySchema`, `simpleQuerySchema` become `createBodySchema`, `updateBodySchema`, `listQuerySchema`, `queryParamsSchema` (approved names). `updateBodySchema` makes `params.id` required (D12). The limit rule is written once, as `LIST_LIMIT = { default: 12, max: 100 }` in `core/persistence`, read by Zod and by the repository (D13).

### 3.4. `base.model.ts`, `status.constants.ts`, `mongoose.util.ts`

- `BASE_SCHEMA_CONTENT` and `BASE_SCHEMA_OPTIONS` are replaced by `createBaseSchema` (4.1) and the shared `SOFT_DELETE_FIELDS` for the entities that opt in.
- `STATUS` stays until the last module moves off it (10 files import it); this ticket adds nothing to it.
- `toObjectId`, `toObjectIds`, `isPopulated`: removed from the services (they move into the repository as private helpers where a pipeline needs them); `mongoose.util.ts` is deleted when empty (D16).

### 3.5. Errors: `AppError`, `ERROR_CODES` and `error.middleware.ts`

**Catalog (D22, 2.2.13).** Each entry carries its code and its status; the code strings stay as they are:

```ts
export const ERROR_CODES = {
  INTERNAL_SERVER_ERROR: { code: 'SYS_001', status: 500 },
  SERVICE_UNAVAILABLE: { code: 'SYS_004', status: 503 },
  BAD_REQUEST: { code: 'REQ_002', status: 400 },
  NOT_FOUND: { code: 'RES_001', status: 404 },
  // ...every existing entry, with its status
} as const

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES]

export class AppError extends Error {
  constructor(
    readonly error: ErrorCode,
    message: string,
    readonly errors?: Record<string, string>,
    options?: { cause?: unknown }
  ) {
    super(message, options)
  }
}
```

- A call reads `new AppError(ERROR_CODES.NOT_FOUND, 'Attempt not found')`; there is no status argument, so a 404 cannot carry `SYS_001` again. The 173 calls are rewritten; for each of the 142 without a code the most specific existing code is chosen (`NOT_FOUND`, `BAD_REQUEST`, `PERMISSION_DENIED`, `CONFLICT`...). A new code is added only when the frontend must tell the case apart, and none is needed today except `SERVICE_UNAVAILABLE`.
- `cause` is the standard option of `Error` (ES2022), so the original error stays attached for the log without a custom field.
- `errors` keeps the name of the field the answer already carries (the field map of a failed validation). The unused `isOperational` parameter is removed (no code reads it).
- Lancevia was read as a reference: its `ErrorCode` also ties code, message and status together. Here the message stays at the call site (the existing messages are specific, for example "Attempt not found"), and the catalog stays one object in one file, as it is today.

**Middleware.** It has two steps, each a short function:

1. `toAppError(err)`: returns `err` if it is an `AppError`; turns the few library errors a client can cause into an `AppError`; returns the generic `INTERNAL_SERVER_ERROR` for everything else. It reads only fields that it has checked exist, so it cannot throw (D20).
2. Render: one answer shape for every error, with `requestId`; a `500` is logged as an error with its `cause`; other statuses are not logged, as today.

| Error | Today (measured 2026-12-06) | After |
| :--- | :--- | :--- |
| `ZodError` | 422 `REQ_001` | unchanged |
| duplicate key from `create`, `updateOne` | 409 `RES_002` with the value | 409 `RES_002`, field names only |
| duplicate key from `bulkWrite`, or no `keyPattern` | the middleware throws; Express sends an HTML page with the stack | 409 `RES_002` (field names when known) |
| body that is not JSON (`err.type` `entity.parse.failed`) | 500 | 400 `REQ_002` |
| body over the limit (`err.type` `entity.too.large`) | 500 | 413 `REQ_003` |
| `maxTimeMS` expired (code 50), network or server-selection error | 500 | 503 `SYS_004` |
| Mongoose `ValidationError` | 400 with Mongoose's text and paths | 500 `SYS_001`, no text (a bug: Zod checks first) |
| `CastError` | 500 | 500 `SYS_001`, unchanged (a bug: every id is checked by Zod) |
| anything else, including a thrown string | 500 | 500 `SYS_001` |

Why `CastError` and `ValidationError` are not client errors: every route with an `:id` and every id in a query or body goes through `validateMiddleware` (checked route by route on 2026-12-06), so these errors mean that our Zod schema and our Mongoose schema disagree, or that our code built a bad query. Answering `400` would blame the client and hide the bug. Lancevia does the same: it has no handler for them, so they are a `500`.

A stale version is not mapped: `save()` is called only for new documents and `orFail()` is not used, so `VersionError` and `DocumentNotFoundError` cannot occur; the `content` ticket makes a stale `expectedVersion` an `AppError` with `CONFLICT` and a message that says to reload.

Success answers get `requestId` in `ResponseTransformer` (D15).

## 4. New components

### 4.1. Base schema: `createBaseSchema`

```ts
export const createBaseSchema = <T>(definition: SchemaDefinition<T>, options: SchemaOptions = {}) =>
  new Schema({ ...definition, ...AUDIT_FIELDS }, { timestamps: true, versionKey: 'version', ...BASE_TO_JSON, ...options })
```

- Every model file builds its schema with it; a model with soft delete adds `...SOFT_DELETE_FIELDS` to its definition. It lives in `core/persistence/base.schema.ts`.
- Signature as built (T4.1): `createBaseSchema<const D extends SchemaDefinition>(definition: D, options: { discriminatorKey?: string } = {})`. A general `SchemaOptions` argument made `InferSchemaType` lose every field (probe on 9.12.3), so the factory takes only the option the models use.
- Why not a global plugin (it was the first idea): Mongoose applies a global plugin to child schemas by default, so the score sub-document and every array element got `createdBy`, `createdAt` and `updatedAt`; a plugin that sets `timestamps` overrode a model's own `timestamps: false`; and a plugin reaches only the models compiled after it is registered (probe on 9.12.3; documents of 9.13.2: "`applyPluginsToChildSchemas`: `true` by default", "apply plugins **before** you call `mongoose.model()`"). The factory has none of these problems and is visible in every model file. A test walks `mongoose.models` and fails for a model without the fields (AC7).
- Fields: `createdBy` and `updatedBy` are nullable `ObjectId` references to `Account`; `null` means the system (jobs and webhooks have no actor).
- Version: `versionKey: 'version'` renames Mongoose's own counter, so there is one field and no `__v`; a new document starts at 0. Mongoose updates it only in `save()` ("If you use `update()`, `findOneAndUpdate()`, etc. Mongoose will **not** update the version key"), so every repository update adds `$inc: { version: 1 }` (probe: the counter, a filter on it, and `save()` all work with the renamed key). `optimisticConcurrency` is **not** set: it only guards `save()` of a loaded document, which no code does. The check `expectedVersion` (a filter on the same field) is the `content` ticket (6.4). Updates use `returnDocument: 'after'` (`new: true` is deprecated since 9.2.0).
- Audit values come from the request context. The context moves from `core/logging/request-context.ts` to `core/context/request-context.ts`, because it now serves logging and persistence; it gains `actorId`, set by `authMiddleware` after the token is verified. The repository reads it in `create`, `updateById`, `updateOne`, `updateMany`, `bulkWrite` and upserts; a job or a webhook has no actor, so the fields are `null`.

### 4.2. `defineList`

```ts
// attempt.validation.ts
export const ATTEMPT_LIST = defineList({
  filters: { forecastQuestionId: objectIdSchema, speakingSessionId: objectIdSchema },
  sortable: ['createdAt'],
  defaultSort: { field: 'createdAt', order: 'desc' },
  pagination: 'offset',
  select: ATTEMPT_LIST_FIELDS
})
export const attemptQuerySchema = ATTEMPT_LIST.requestSchema // { query: ... } for validateMiddleware
export type AttemptQuery = ListQuery<typeof ATTEMPT_LIST>   // z.infer of the same schema
```

- The request schema is `page` and `limit` (or `cursor` and `limit`; nothing for `none`), `sortBy` (a `z.enum` of `sortable`) and `sortOrder` only if `sortable` is declared, `search` only if `searchable` is declared, and the declared `filters`. A list that declares neither always uses `defaultSort` (owner, 2026-12-07; AIP-132: ordering and filtering are added only when there is a need). A `limit` above `LIST_LIMIT` answers `422` like any wrong value of a declared key (7.3), not a silent cut; the web app asks for at most 100. Unknown keys are stripped (7.3); a `sortBy` outside the list is `422`.
- The repository call is `repository.list(ATTEMPT_LIST, query, where)`. `where` is the part the server imposes (`{ userId }`); it is combined with the client filters by `$and` after them, so the request cannot replace it (AC6).
- Client filters, the server `where`, the search and the cursor condition are each one element of a single `$and`, so none overwrites another (D9).
- `list` appends `_id` to the sort in the same direction (D1) and checks the filter keys against `ATTEMPT_LIST.filters` again, so a service that skips Zod still cannot filter on an unlisted field.
- `pagination`: `offset` returns today's shape `{ data, meta: { page, limit, total, totalPages, hasNext, hasPrev } }` (the response transformer already builds it; the count and the page are read in parallel, as today); `cursor` returns `{ data, meta: { limit, hasNext, nextCursor } }`; `none` is `listAll(config, where)`: it reads `cap + 1` rows and throws if the extra row exists, so a catalog that outgrows its cap is found, not cut.
- `select` is the list projection; without it, the list reads whole documents. Each list declares it when the document is large (the attempt carries the analysis; the history shows only the summary). The design of each module ticket sets it; this ticket sets it for `attempt` as the first user.

The choice between plain Zod per list and `defineList` (the owner's option 2) is the option used here: one declaration prevents the schema and the whitelist from drifting.

### 4.3. Cursor

- Encoding: `base64url(JSON([sortValue, id]))`, version byte first. The API documents it as an opaque string that a client never parses (AIP-158 asks for opaque tokens so that clients do not depend on their content). It is not signed: the cursor only narrows a query that already carries the server's `where`, so a forged cursor cannot reach another user's rows; it can only fail validation.
- Decoding: Zod parses `sortValue` with the declared type of the sort field (`date`, `number` or `string`) and `id` with `objectIdSchema`; any failure is `422` (AC5).
- Filter: for a descending sort, `{ $or: [{ f: { $lt: v } }, { f: v, _id: { $lt: id } }] }`; ascending uses `$gt`. The repository reads `limit + 1` rows, drops the extra one and sets `hasNext`.
- Rules: a cursor list has one sort field plus `_id`, both in the same direction, the field is never null, and the list declares the index `(…where fields, sortField, _id)`. `explain` in the test must show no `SORT`.
- First caller: none yet, so by the exception of AC5/7.1 the code is tested through a test-only model and the first real caller is the `chat` module. The harness records both existing candidates (credit history 8,000 keys to count, history 12,000) as acceptable at this size, so no existing list changes kind now.

### 4.4. `ITransactionRunner`

```ts
export interface ITransactionRunner { run<T>(work: () => Promise<T>): Promise<T> }
```

- Implementation `TransactionRunner` in `core/persistence/transaction-runner.service.ts` (coding standards 3.7 and 3.7.1: one implementation, so no technology in the name, and `service` as the role), registered under `TOKENS.ITransactionRunner`. `mongoose.set('transactionAsyncLocalStorage', true)` is set in `connectDB` and in the test harness before connecting, so repositories never pass a session; `run` throws if the option is off, instead of silently running outside the transaction.
- Verified in the source of 9.12.3: the session is attached only by `connection.transaction()` (not `session.withTransaction()`), and only when the options object has no `session` key (`Object.hasOwn`), so `{ session: undefined }` turns it off. Every such key is removed, not set to `undefined`.
- A second `AsyncLocalStorage<boolean>` marks "inside a run"; a nested `run` calls the work directly (join), because with `transactionAsyncLocalStorage` "nested transactions are also independent of each other" (documents) and Mongoose's own store is internal.
- Rules written in the persistence document: no `Promise.all` of database operations inside `run` (parallel operations in one transaction are undefined); no `Model.collection.*` inside `run`; external calls (queues, sockets, HTTP) are made after `run` returns.
- Retry of a transient error (7.5, closed): `withTransaction()` retries, and the source of 9.12.3 states that the function runs again, so the rule above is mandatory: nothing inside `run` may have an effect outside the database.
- Callers: the 9 `withTransaction(` calls in 8 services and every `session` parameter (153 lines) are rewritten; a repository method that took `session` loses it.

### 4.5. Request-time defaults

`maxTimeMS` uses Mongoose's documented global option, `mongoose.set('maxTimeMS', env.DB_QUERY_TIMEOUT_MS)` (default 10,000), which "attaches maxTimeMS to every query"; no hook is written. It does not reach `updateMany` (probe); writes filter by indexed fields, so they are left without it. A repository aggregation sets it with `Aggregate.option({ maxTimeMS })`, because the documents do not say that the global option reaches `aggregate`. A stopped query raises `MongoServerError` code 50 (`MaxTimeMSExpired`, probe), mapped to 503. `autoIndex` is `env.DB_AUTO_INDEX` (default true in development and test, false in production, as the Mongoose guide recommends: "it is recommended this behavior be disabled in production"), and `pnpm db:sync-indexes` calls `syncIndexes` per model and prints the difference (AC17).

## 5. Populate inventory (54 sites in modules)

This ticket changes no populate; it adds the lint warning and records the owner of each site. A site with `select` and at most one level stays.

| File | Sites | Owner ticket | Treatment |
| :--- | :--- | :--- | :--- |
| `voice-room/voice-room.service.ts` | 18 | `voice-room` | participants and host profile: batch read through `account/public.ts`, or snapshot at join |
| `practice/attempt/attempt.service.ts` | 8 | `practice` | `audioFileId`, `forecastQuestionId` chains: snapshot (`questionSnapshot`) and a batch read of files through `file/public.ts` |
| `account/account.repository.ts` | 7 | `account` | role and permission tree: keep with `select`; flatten the 3-level chain |
| `content/forecast-question/forecast-question.service.ts` | 5 | `content` | topic and voice: keep with `select` |
| `content/voice/voice.service.ts` | 4 | `content` | file: batch read through `file/public.ts` |
| `account/group/group.service.ts`, `account/account.service.ts` | 3 + 3 | `account` | group and permissions: keep with `select`; `getList` gets a page and a declared list (D17) |
| `practice/jobs/vocabulary-extraction.service.ts` | 2 | `practice` | read ids, batch the rest |
| `tts/generated-audio.service.ts`, `content/vocabulary/*`, `forecast-topic`, `forecast` | 1 each | their module | check `select` |

The per-site table with the exact path and depth is generated by `pnpm lint` (the warning list) and committed as `docs/specs/core-persistence/populate-baseline.txt` in the structure commit, so the ratchet compares against a file, not against memory.

## 6. Indexes

| Collection | Change | Evidence |
| :--- | :--- | :--- |
| `attempt` | add `(userId, createdAt: -1, _id: -1)`; extend `(userId, forecastQuestionId, createdAt: -1)` with `_id: -1`; drop the single `userId_1` | F1; the single `userId_1` is a prefix of the new index. The single `status_1`, `isPublic_1`, `analysisProfile_1` are reviewed in the `practice` ticket, with the `explain` of every attempt query |
| `attempt` (score sort) | `scores.overall` is not sortable in the history (D-3); the leaderboard keeps its own index and its `SORT` is reviewed in the `practice` ticket | baseline: 12,000 documents examined |
| `payment` | remove the duplicate `orderCode` declaration; keep `unique` | F4 |
| `creditlog` | `(userId, createdAt: -1, _id: -1)` | AC4 |
| every collection with soft delete and a unique field | partial unique index with `partialFilterExpression: { deletedAt: null }` | 2.1.13 |
| `file`, `generatedaudio`, `question`, `session` | remove duplicate declarations after comparing with `syncIndexes` output | 2.1.12 |

Rule: an index is added only with the `explain` that needs it, and is removed only with the `explain` of every query on the collection.

## 7. Defect to test map

A test that `main` can load is written in commit 2 as `it.fails`: it passes on `main` by failing, and each was run once as a plain `it` to check that it fails for the reason of its defect. A test of a new component cannot load on `main` (its module does not exist) and is written with its code.

| Defect | Test | Commit | Fails on `main` because |
| :--- | :--- | :--- | :--- |
| D1 | `tests/persistence/list.test.ts`: three pages of rows with equal sort value, no repeat or skip | 4 | no tie-breaker; on `main` the order of equal values is not stable, so no reliable failing test exists there |
| D2 | `tests/persistence/repository.test.ts`: `create` and `findById` have the same keys; in commit 3 also `updateById`, and a populated document has `id` (passes from commit 3, after the id shape); `list` in commit 4 | 2, 3 | `create` returns virtuals |
| D3, D4 | no failing test: `restoreById` is deleted (7.4) and the double exclusion goes with `aggregatePaginate`; `tests/persistence/partial-index.test.ts` checks the partial index | 4 | `$unset`, double `$match` |
| D5, D18 | `tests/persistence/repository.test.ts` | 2 | count semantics; empty filter accepted |
| D6 | no test: closed by the Mongoose source (`updateValidators.js`: `const context = query`) and the 9.13.2 documents | - | option ignored |
| D7 to D9 | `tests/persistence/query-filters.test.ts` in commit 2 (`'true'`, `'007'`, `'0x10'`, `format`, range cast, `or()` after `search`); in commit 4 `QueryBuilder` is deleted and the file with it, and `list.test.ts` checks the current behavior: a declared filter keeps its text, the server condition survives a client filter and a search, the search is literal | 2, 4 | `castValue`, `or()` overwrite |
| D10 | `tests/persistence/list.test.ts`: ownership cannot be overridden whatever the order of the keys; `status[$ne]` is refused | 4 | filter built by key order |
| D11 | `tests/persistence/repository.test.ts`: string ids in every method, no `ObjectId` built by the repository | 3 | `findById` builds `new Types.ObjectId(id)` itself |
| D12 | `tests/unit/base-validation.test.ts` | 2 | optional id |
| D13 | `tests/persistence/list.test.ts`: the limit comes from `LIST_LIMIT` | 4 | two copies |
| D14, D15, D20, D21, D22 | `tests/api/errors.test.ts`: one case per row of the table of 3.5, each built with a real error (database, body-parser); a test that every catalog code is unique; a grep that no `new AppError(` passes a status (the catalog test and the grep come with the catalog) | 2, 4 | see 3.5 |
| D16 | removed with the file | - | dead filter |
| D17 | `tests/api/account.test.ts` (commit 2); `tests/persistence/list.test.ts`: `findMany` without limit does not compile, `listAll` stops at the cap (commit 4) | 2, 4 | unbounded |
| D19 | `tests/persistence/timeout.test.ts` with a deliberately slow query and a small `maxTimeMS` | 4 | no limit |
| AC10 | `tests/persistence/transaction.test.ts`: each operation rolled back, nested join, no parallel use | 3 | per 2.1.13 |
| AC5 | `tests/persistence/cursor.test.ts` | 4 | new |
| AC7 | `tests/persistence/base-model.test.ts` walks `mongoose.models`; a child schema has no audit field; `versioning.test.ts` | 4 | no base schema |
| 5.1 | `tests/api/response-shape.test.ts`: the body of the history, credit history, room list, forecast list, question detail and `account/me`, and three error answers, with ids and dates normalized, saved as snapshots | 2 | passes on `main`; must not change in commit 3 |

## 8. Measurement plan (AC18)

- The harness of the baseline stays in `tests/perf/` and runs only when `PERF_REPORT` names the file to write (`PERF_REPORT=<path> pnpm exec vitest run tests/perf`). The numbers of `main` are saved in `docs/specs/core-persistence/baseline-main.json` (7 KB) in the test commit.
- Pass rule per screen: no `COLLSCAN`, no `SORT` stage, `docsExamined` at most 10 times the rows returned, and a query count not above the baseline. History must go from 12,000 examined keys with `SORT` to 12 and no `SORT`.
- Write cost: 10,000 `insertMany` and 10,000 `updateOne` on `attempt` with and without the base schema fields and the extra index, median of 5 runs; the result and the verdict go in the pull request. A slowdown above 20 percent is reported to the owner before the index is kept.
- The free space of `/` is checked before each run (3 GB is the usual floor for builds; the in-memory database needs far less, and the data is dropped at the end).

## 9. Documents changed (AC21)

`01-coding-standards.md` (2.5 status, 7.2 and 7.3 lists and ids), `02-layers-and-modules.md` (services have no session or `ObjectId`), `03-data-persistence.md` (2.2, 2.3, 3.2 to 3.5, 4.1: list, cursor, base schema, runner, indexes), `06-data-dictionary.md` (audit and version fields), `04-validation.md` (`defineList`), `02-error-codes.md` (the mapping table, `SYS_004`, the catalog shape, the removal of deviations 4.1 and 4.2) and `01-api-conventions.md` (answers, `meta`, `requestId`), `layout-and-index.md`, and the backlog (the error catalog of row 17 is done here).

## 10. Commit plan on this branch

1. `docs(core-persistence): spec` (requirements, design, tasks).
2. `test(core-persistence): defect tests and measurement harness` (the characterization snapshots; the defect tests that run through the HTTP API or an API that exists on `main`, written as `it.fails` so they pass on `main` by failing, which records the proof; harness; `baseline-main.json`). Tests of new components cannot load on `main` and come with their code in commits 3 and 4 (decided with the owner on 2026-12-06).
3. `refactor(core-persistence): runner, id shape, layering` (no behavior change; populate baseline file; lint rules).
4. `refactor(core-persistence): list, cursor, base schema, error catalog, indexes` (behavior; docs; every `it.fails` becomes `it`).

## 11. Risks and open decisions

- **R1.** `createBaseSchema` changes every model at once, and the seed and the 29 existing test cases must still pass; the base-model test and the full suite run in commit 4.
- **R2.** Removing `session` touches 8 services that `refactor/billing` also changes (payment, wallet). The conflict is small (2.2.12) but the billing rebase needs the owner's permission (7.6).
- **R3.** `transactionAsyncLocalStorage` is global; code that runs outside `run` is unaffected, but a leaked transaction would appear as writes that vanish. The nested and rollback tests are the guard.
- **R4.** Cursor has no real caller until `chat`; it is kept small (one file, one test) and is the first thing to cut if the owner prefers (AC16 exception).
- **R5.** The 6 `$lookup` stages of `forecast-question` and `forecast-topic` do not filter `deletedAt`. No content is soft deleted today (only `account` calls `softDelete`), so nothing is wrong yet; the rule is written in the persistence document and the lookups are fixed in the `content` ticket, which brings soft delete to content.
- **R6.** The catalog change touches the 173 `new AppError(` calls in every module. It is mechanical, but each of the 142 needs a code chosen by reading its case; the error answers of `response-shape.test.ts` (a 404, a 403, a 409) show the change.
- **D-1.** Decided by the owner: `restore` is not in the base. Only accounts may need it; it would be an operation of the `account` module, because a restore can collide with a new record that reused a unique value.
- **D-2.** Decided by the owner: unknown keys are stripped without an error; declared keys are validated; a write body logs the names of the stripped keys at `warn`.
- **D-3.** Decided by the owner: `scores.overall` is not sortable in the history list.
- **D-4.** Names of delete operations: `softDelete(id)` and `hardDeleteMany(filter)`, the two with callers; `hardDelete(id)` is not added (no caller). Replaces the earlier `hardDelete(filter)`, whose name did not say it deletes many.

## 12. Measured result (T4.7, 2026-12-07)

Same harness and data as `baseline-main.json` (30,000 attempts, 20,000 credit logs, 2,000 rooms). Documents and keys examined by the list query; times in milliseconds vary with the machine and are not compared.

| Screen | `main` | This branch |
| :--- | :--- | :--- |
| History, first page | `SORT` in memory, 12,000 keys | `IXSCAN(userId, createdAt, _id)`, 12 keys, no `SORT` |
| History, deep page | `SORT` in memory, 12,000 keys | 1,200 keys (the skip of offset paging), no `SORT` |
| History, `sortBy=scores.overall` | `SORT` in memory, 12,000 documents | not sortable (D-3), served like the first page |
| Credit history | 12 | 12, index `(userId, createdAt, _id)` |
| Room list | 12 | 12, index `(status, createdAt, _id)` |
| Leaderboard, login, question detail | unchanged | unchanged (the leaderboard `SORT` is reviewed in the `practice` ticket) |

Query count per screen is the same as on `main`. The `_id` tie-breaker needs the three indexes above; without them the history read 12,000 documents, the credit history 8,000 and the room list 100, so they stay in this ticket while the other index changes of section 6 move to the module tickets. The only index sync failure is the duplicate `Payment.orderCode`, as on `main` (module ticket).

Write cost, 10,000 writes on an attempt-like model, median of 5 runs, with and without the audit fields, `version` and the new index: `insertMany` 753 ms plain, 722 ms with them; `updateOne` one by one 24,429 ms plain, 24,675 ms with `updatedBy` and `$inc version` (+1 percent, under the 20 percent limit).

Gates: `tsc` 0 errors; `pnpm lint` 0 errors and 175 warnings (211 on `main`); `pnpm deps` 0 errors and 62 warnings; `pnpm build` passes; 82 tests pass, 1 skipped (the harness); line coverage of `core/persistence` 95.1 percent.
