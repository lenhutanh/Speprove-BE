# Data Persistence

How the backend stores data: MongoDB through Mongoose, Redis for short-lived state, and the rules for repositories, transactions and indexes. The collections and their fields are in the [data dictionary](./06-data-dictionary.md).

## 1. Stores

| Store | Holds | Access |
| :--- | :--- | :--- |
| MongoDB (replica set) | All business data: accounts, content, attempts, payments, credit ledger, sessions, voice rooms | Mongoose models, only through repositories |
| Redis | Job queues (BullMQ), cache, OTP and pending registration, OAuth state, socket tickets, rate-limit counters | `CacheService`, `QueueRegistry`, `RateLimiterService` |
| Object storage (Cloudflare R2) | Uploaded and generated files in three buckets: `quarantine`, `private`, `public` (the `File` collection keeps the metadata and `storageKey`) | `src/modules/file/adapters/storage` |

1.1. MongoDB must be a **replica set**: payment and credit use multi-document transactions, which a standalone server does not support.
1.2. One database per environment (`DATABASE_NAME`). A seed script that deletes collections must never point to a shared database.

## 2. Models

2.1. A model is a Mongoose schema in `<module>/<module>.model.ts`, exported as `models.X || model(...)`.
2.2. Every model schema is built with `createBaseSchema(definition, { discriminatorKey? })` (`src/core/persistence/base.schema.ts`). It adds `createdAt` and `updatedAt` (timestamps), `createdBy` and `updatedBy` (nullable references to `Account`), the version key `version` (no `__v`), and `toJSON` with virtuals. A model with soft delete spreads `SOFT_DELETE_FIELDS` (`deletedAt` and `deletedBy`, both `null` when live). A child schema is a plain `new Schema(..., { _id: false })` and gets none of these fields; a discriminator inherits them from its base.
2.6. `createdBy` and `updatedBy` come from the request context (`src/core/context/request-context.ts`): `authMiddleware` sets the actor after it verifies the token, and the repository writes it in `create`, `updateOne`, `updateById`, `updateMany`, `bulkWrite` and upserts (`createdBy` through `$setOnInsert`). A job, a webhook or a socket event has no actor, so the fields are `null`.
2.7. A new document starts at `version` 0. Every repository update adds `$inc: { version: 1 }`; a document inserted by an upsert therefore starts at 1. `save()` of a loaded document uses the same key. A filter on `version` makes an update fail when another write came first.
2.3. A new status or kind is stored as an `UPPER_SNAKE_CASE` string from its module's `*.constants.ts` (coding standards 2.5.1; `VOICE_STATUS`, `VOICE_GENDER`). Older ones are numbers from `*.constants.ts` (for example `STATUS` in `status.constants.ts`: `ACTIVE 1`, `PENDING 0`, `PROCESSING 2`, `LOCKED -1`, `DELETED -2`, `REJECTED -3`, `FAILED -4`). `ATTEMPT_STATUS`, `MOCK_TEST_STATUS`, the scoring stages and the failure codes are strings.
2.4. A secret field is `select: false` (`Account.password`).
2.5. References between modules are stored as ids (`ObjectId` with `ref`). Reading the other module's data goes through its service, not `.populate()` ([layers and modules](../07-development-guides/02-layers-and-modules.md), section 3).

## 3. Repositories

3.1. A repository extends `BaseRepository<T>` (`src/core/persistence/base.repository.ts`) and implements the module's `I<Name>Repository` interface, registered under a token in `di.constants.ts`.
3.2. `BaseRepository` offers: `findById`, `findOne`, `findMany`, `list`, `listAll`, `count`, `create`, `updateById`, `updateOne`, `updateMany`, `softDelete`, `hardDeleteMany`, `bulkWrite`, and the protected `aggregate` and `aggregatePage`. Transactions are not a repository method (section 4).
3.3. Repository methods take ids as strings. Reads and `create` return plain objects (`lean`) with `id` as a string and no `_id`; every other `ObjectId`, at any depth (a reference, an array of references, a field of a sub-document), is a string too, and a `Map` field is a plain object. The type is `Entity<T>`, built from Mongoose's own `ObjectIdToString` and `FlattenMaps`. A populated document has the same shape, and a reference to a deleted document becomes `null`. There is no `lean: false`. A pipeline that needs an `ObjectId` builds it inside the repository and maps its rows with `toEntity` (`src/core/persistence/entity.util.ts`).
3.4. A model with a `deletedAt` path is filtered by soft delete: queries add `deletedAt: null` unless `includeSoftDeleted` is set. Delete with `softDelete`; use `hardDelete*` only for data that must disappear.
3.5. Three kinds of read return many rows, chosen by who decides what is read:
- A list a client pages through is declared once with `defineList` (`src/core/persistence/list.ts`) in the module's `*.validation.ts`, named `<ENTITY>_LIST`. The declaration names the kind of paging (`offset` or `cursor`), `defaultSort`, and only what the list needs of `filters`, `searchable` and `sortable`; it builds the route's request schema (`requestSchema`) and the query type (`ListQuery<typeof X_LIST>`). The service calls `repository.list(X_LIST, query, where, populate)`: `where` is the condition the server imposes (`{ userId }`), joined with the client's filters, search and cursor in one `$and`, so the request cannot replace it. The sort always ends with `_id`, so equal values never repeat or skip a row between pages. A key the declaration does not name is refused by the repository too, for a caller that skips the schema.
- A small catalog read whole (credit packages, voices, permissions) is declared with `pagination: 'none'` and a `cap`, and read with `listAll(config, query, where)`, which applies the `search` and the filters the list declares like `list` does; it throws when the catalog outgrows its cap instead of cutting it.
- A read the server makes for itself (the attempts of one mock test, a leaderboard of 10) uses `findMany`, which requires a `limit` and throws above `MAX_READ` (500).

A list over an aggregation (`forecast-question`, `forecast-topic`) builds its pipeline in its repository with `listSort` and `searchCondition` from the same declaration and pages it with `aggregatePage`.
3.5.1. A `cursor` list sorts on one field that is never null, declares its `sortType` (`date`, `number` or `string`) and an index `(where fields, sort field, _id)`. The cursor is an opaque string: a client sends back `meta.nextCursor` as it is and never reads it.
3.6. A custom query goes in the module's repository, not in the service.
3.7. Only repositories, models and `core/persistence` import `mongoose`, `mongodb`, `bson` or a model value; other files may import a model's types with `import type`. ESLint reports a breach as an error, with no exception in the code that runs (test files are exempt because they build ObjectIds and model-shaped values on purpose): another module's data is read through its service (for example `QuestionService.getSummary` for a voice room). A `populate` names its fields with `select` and goes at most two levels deep; ESLint warns otherwise, and the current sites are counted in `docs/specs/core-persistence/populate-baseline.txt`, which may only shrink.

## 4. Transactions

4.1. A write that changes more than one document runs inside `transactionRunner.run(async () => ...)`: the service injects `ITransactionRunner` (token `TOKENS.ITransactionRunner`, class `TransactionRunner` in `src/core/persistence`). `connectDB` turns on Mongoose's `transactionAsyncLocalStorage`, so Mongoose attaches the transaction's session to every query, `save`, `insertMany`, `bulkWrite` and `aggregate` made inside the work; no service or repository passes a session. A `run` started inside another `run` joins the outer transaction, so a service can call another module's service that has its own `run`.
4.2. Used today for: payment confirmation (status change and credit grant), the credit charge when an attempt or a mock test is created, the refund of a failed attempt or mock test, account creation through Google sign-in, and the import of forecast topics and questions.
4.3. **The balance invariant:** `Account.balance` and the `CreditLog` ledger change together in one transaction, and a charge is conditional on enough balance so two parallel requests cannot make it negative. The rules are in [payment and credit](../04-business-logic/02-payment-and-credit.md).
4.4. A transaction contains database work only. Calls to a third-party service happen before or after it.
4.5. The work may run more than once: MongoDB retries a transaction after a transient error. A queue job, a socket event, a mail or an HTTP call made inside the work could happen twice, so they all come after `run` returns.
4.5.1. A status change that must not race uses a state-conditional update: `AttemptRepository.transition` and `MockTestRepository.transition` write only when the document is in an allowed source state and return `null` otherwise.
4.6. Inside the work, database operations run one after another, never in `Promise.all`: parallel operations in one transaction are not supported. Do not call `Model.collection.*` (a driver call that gets no session), and do not pass an options object with a `session` key, even `undefined`: Mongoose attaches the transaction's session only when the key is absent.

## 5. Indexes

5.1. Indexes are declared in the model (`unique`, `index`, `schema.index`). The application does not create or drop indexes by a migration; Mongoose builds them at startup (its default; `autoIndex` is not disabled).
5.2. A unique constraint is the last defence against a race (duplicate email, duplicate session id, duplicate order code). The service also checks first to give a clear error; the index catches what the check misses and surfaces as `409` (`RES_002`). Database errors are recognized only through `core/persistence/database-error.util.ts` (`isDuplicateKeyError`, `duplicateKeyFields`, `isTransientDatabaseError`), by `errorMiddleware` and by code that handles a duplicate key itself (to reuse the row that won the race, or to answer its own error); no other file compares a database error code or name.
5.3. `Session` has a TTL index on `expiresAt` that removes expired sessions.
5.4. Do not add an index that a compound index already covers by prefix. The audit found 75 secondary indexes, 8 of them redundant, and one duplicate on `Payment.orderCode` (finding F15).

## 6. Redis Keys

| Prefix | Content | TTL |
| :--- | :--- | :--- |
| `register:<email>` | Pending registration (email, hashed password) | 300 s |
| `verify:<email>` | OTP | 180 s |
| `reset-password-token:<token>` | Email allowed to reset the password | 300 s |
| `google-oauth-state:<state>` | Google sign-in state | 300 s |
| `socket-ticket:<ticket>` | User id for a socket handshake | 30 s |
| `rl:str:*`, `rl:fst:*` | Rate-limit state (strict and fast limiters) | twice the window |

6.1. Keys are built with `buildRedisKey({ PREFIX }, suffix)` so a prefix lives in one constants file.
6.2. Nothing in Redis is the only copy of business data. Redis can be flushed without losing accounts, payments or attempts; pending registrations and OTPs are lost, which is acceptable.

## 7. Data Changes

7.1. A change to a schema that existing documents do not satisfy needs a script that updates them, run per environment, and a note in the pull request. Mongoose does not migrate data.
7.2. Reference data (groups, permissions, voices, credit packages) comes from the seed; see the warning in [local setup](../02-getting-started/01-setup-local-env.md), section 6.
