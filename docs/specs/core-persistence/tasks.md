# Core Persistence: Tasks (Backend)

> Branch: `refactor/core-persistence`. Requirements and design are approved. Status: **Step 3: Tasks (approved 2026-12-06)**.
> Four commits, in this order: **C1** spec, **C2** tests and harness, **C3** structure (no behavior change), **C4** behavior. Commits stay local; no Claude trailer.
> Gate after every task that changes code: `pnpm build`, `pnpm test`. Before each commit: `pnpm lint`, `pnpm deps`, and `pnpm exec prettier --check` on the changed files. Check `df -h /` before any measurement run (the disk is small).
> `AC` is a requirement in [requirements.md](requirements.md); `D` is a defect of its section 2.1.10; `§` is a section of [design.md](design.md).

---

## C1. Spec

- [ ] **T1.1.** Commit `requirements.md`, `design.md`, `tasks.md` (`docs(core-persistence): spec`). Done when `git status` shows nothing else staged.

## C2. Tests and measurement (no change to `src/`)

- [x] **T2.1.** Harness: add login and question detail to `tests/perf/data-layer-baseline.test.ts` (F5 of the design): one account with a known password hash, one forecast with its topics and 200 questions. Done when both screens appear in the report.
- [x] **T2.2.** Run the harness on this branch (equal to `main` in `src/`) and save the report as `docs/specs/core-persistence/baseline-main.json`. Check `df` first; drop the database at the end. Done when the file holds eight screens and the plans of section 2 of the design.
- [x] **T2.3.** Test helpers in `tests/helpers/` only if two test files need the same setup; none was needed (each file sets up what it uses with `tests/helpers/mongo.ts` and `tokens.ts`).
- [x] **T2.4.** C2 holds only tests that run against the code of `main`: the characterization snapshots, which pass, and the defect tests that go through the HTTP API or an API that exists on `main`, written with `it.fails` so the suite stays green and the failure on `main` is the proof (each was run once as a plain `it` to check that it fails for the reason of its defect). Tests of new components (runner, `defineList`, cursor, `createBaseSchema`, timeout, partial index) cannot load on `main` (their modules do not exist yet) and are written with their code in C3 and C4. Done when `pnpm test` is green.
  - `tests/api/response-shape.test.ts` (5.1): the bodies of the history, credit history, room list, forecast list, question detail and `account/me`, and three error answers (an attempt that does not exist, a missing permission, a duplicate group name), ids and dates normalized, as snapshots. They pass on `main` and must not change in C3.
  - `tests/persistence/repository.test.ts` (D2, D5, D18): `create` and `findById` return the same keys; `updateMany` tells "matched" from "modified"; `updateMany` and `hardDeleteMany` refuse an empty filter.
  - `tests/persistence/query-filters.test.ts` (D7, D8, D9, through `QueryBuilder` as it is on `main`): a string filter keeps `'true'`, `'007'`, `'0x10'`; a field named `format` is not a date; `whereGt` casts like `where`; `or()` keeps the `$or` of `search`. In C4 the file is rewritten against `list`, where the same cases must hold.
  - `tests/unit/base-validation.test.ts` (D12): an update schema refuses a request without `params.id`.
  - `tests/api/errors.test.ts` (D14, D15, D20, D21, D22), with real errors through the app or through `errorMiddleware` behind a real Mongoose call: a duplicate from `bulkWrite` answers JSON 409; a duplicate does not echo the value; a Mongoose `ValidationError` answers 500 without Mongoose text; a malformed JSON body answers 400 `REQ_002`; a body over the limit 413 `REQ_003`; an unreachable database 503 `SYS_004`; a 404 carries `RES_001`; a missing permission carries `PERM_001`; a success answer carries `requestId`.
  - `tests/api/account.test.ts` (D17): the account list answers one page, not every account.
  - Recorded instead of a failing test on `main` (design section 7): D1 (on `main` the order of equal values is not stable, so a test could pass or fail by chance; C4 has a deterministic test), D3 and D4 (the functions are deleted), D6 and D16 (reasons already given), D10, D11 and D13 (tested with `list` and the id shape in C3 and C4), D19 (tested with `maxTimeMS` in C4).
- [x] **T2.5.** Remove the scratch probes of the review (`probe*.cjs` in the scratchpad) and tidy the harness: no `await` on `.on(...)`, the report path is required from `PERF_REPORT` instead of a default under `/tmp`. (7.5 and 7.7 are closed by the documents and the source; the partial-index case is covered by its test.)
- [x] **T2.6.** Commit C2 (`test(core-persistence): defect tests and measurement harness`). The harness is skipped unless `PERF_REPORT` is set.

## C3. Structure (no behavior change: the answers of the API do not change)

Order matters: T3.1 first, because after it no repository method takes a session.

- [x] **T3.1.** Transaction runner (AC10, 2.2.9, §4.4).
  1. Add `ITransactionRunner` and `TransactionRunner` in `core/persistence`, token `TOKENS.ITransactionRunner`, registered in `main/container.ts` (the test container calls the same setup).
  2. Set `mongoose.set('transactionAsyncLocalStorage', true)` where the connection is made.
  3. Replace the 9 `withTransaction(` calls (account, speaking-analysis, payment, auth, forecast-question, forecast-topic, speaking-session, attempt services).
  4. Remove every `session` parameter and the `ClientSession` imports (153 lines in services, plus repositories and the interfaces).
  5. In each `run`, look for `Promise.all` over database operations and make them sequential; look for queue, socket and HTTP calls inside the run and move them after it. Found: one `Promise.all` (`AccountService.createUser`, called inside the Google sign-in run), made sequential; no external call inside a run.
  6. Remove `withTransaction` from the base.
  7. Write `tests/persistence/transaction.test.ts` (AC10): rollback of `create`, `save`, `insertMany`, `bulkWrite`, `updateOne`, `findOneAndUpdate`, `countDocuments`, `aggregate`; a nested `run` joins; a run that throws leaves nothing.
  Done when no file contains `ClientSession`, `withTransaction`, `dbSession` or a `session` option (grep; the word `session` stays as the name of the login session and of the mock test), `transaction.test.ts` is green and fails when the runner is broken (checked: without the join, without the transaction, and with `{ session: undefined }` on `save`), and the credit tests of `tests/api` are green.
- [x] **T3.2.** Dropped with the owner on 2026-12-06 (design approach 4): own `Filter` and `Patch` types would need deep path types or be weaker than Mongoose's; the interface lives in `core/persistence`, where AC1 allows `mongoose`. `Page` and `CursorPage` come in C4 with `list` and the cursor.
- [x] **T3.3.** Id shape (AC1, AC2, AC3, 2.2.4).
  1. `toEntity` in the base repository: `id` as a string and no `_id`, for every read and for `create`; the repository `populate` option always passes `populate()`'s documented `transform` with `toEntity`, so populated documents carry `id` too (mappers can then stop reading `_id` in this commit).
  2. Move module by module, running the module tests after each: account, auth, content, practice, assessment, billing, file, tts, voice-room, notification. Replace `_id.toString()` (71), `toObjectId` (45), `new Types.ObjectId` (14) and `ObjectId` in services (69). A pipeline that needs an `ObjectId` is built inside the repository.
  3. Mappers read `id`.
  Done when the ESLint rule of T3.5 reports no `ObjectId`, `_id` or `mongoose` import in a service, a controller or a mapper, and the snapshots of `response-shape.test.ts` did not change (the route-list snapshot cannot show it).
  Note: all modules moved; `mongoose.util.ts` deleted; the JWT payload carries `id` instead of `_id` (old tokens stop working, there are no real users). tsc, build, lint (195) and deps (62) unchanged; 47 tests pass, 19 expected fail. One snapshot changed, accepted by the owner: the practice history no longer answers `question: {}` for an attempt whose question is not populated (design §3.1).
- [x] **T3.4.** Base repository surface (AC16): remove `exists`, `createMany`, `restoreById`, `hardDeleteById`; rename `softDeleteById` to `softDelete(id)` and keep `hardDeleteMany(filter)`; `findMany` requires `limit`, and a read above `MAX_READ` (500) throws instead of cutting (give every existing call a limit that matches what it needs, and record any call that needs more); drop `context: 'query'`. Remove `aggregatePaginate` from the base and write `paginateAggregate` in the two callers (forecast-question, forecast-topic). Done when the unused-method script of AC16 prints nothing.
  Note: done. `MAX_PAGE_LIMIT` and `MAX_READ` are exported from `base.repository.interface.ts`. Limits given: attempts of a session use `MAX_QUESTIONS_PER_SESSION` (14, from `MOCK_TEST_QUESTIONS`, which `createNew` now uses too; the unique index on `(speakingSessionId, forecastQuestionId)` allows one attempt per question); the import check uses `questionIds.length`; the catalogs (permissions, credit packages, voices) use `MAX_READ`. Calls that may need more than `MAX_READ` later: the navigation of a question detail reads every Part 2 question of a category and every Part 3 question of a parent (`forecast-question.service`), to be replaced by a query in the repository. Found and fixed with the owner's agreement: `getRecentSpeakingSessions` read three sessions without a sort, so they were not the most recent ones; it now sorts by `createdAt` descending. Caller count of each base method outside `core/persistence`: none is zero. D2 now passes and is an `it`; `findMany` above `MAX_READ` has a test. Lint 189 warnings (195 before), deps 62, 50 tests pass, 18 expected fail.
- [x] **T3.5.** Layering and populate (AC1, AC12).
  1. ESLint `no-restricted-imports` for `mongoose` and for `**/*.model` outside `*.repository.ts`, `*.model.ts` and `core/persistence`; a warning for the modules not yet moved, with the count recorded.
  2. ESLint (or a small script run by `pnpm lint`) that warns for a `populate` without `select` and for one deeper than two levels; save the list as `docs/specs/core-persistence/populate-baseline.txt`.
  3. A `pnpm deps` rule that keeps services from importing `core/persistence` internals other than the types.
  Done when `pnpm lint` has no more warnings than before plus the recorded ones.
  Note: done. Type-only imports of a model are written `import type` (57 files), so the rule uses `allowTypeImports`; the two value imports left (`Account` in `account.service`, `Question` in `voice-room.service`) only warn. The populate rule is `no-restricted-syntax` with esquery selectors; the baseline counts sites per file (29: 28 without `select`, 1 three levels deep), not per line, so an unrelated edit does not move it. The `deps` rule allows interfaces, `entity.util`, `status.constants`, `base.mapper` and `base.validation`; its 8 warnings are the services that still use `QueryBuilder`, removed in C4. Lint 217 warnings (189 + 31 recorded - 3 fixed), deps 70 (62 + 8), tests unchanged. The AC1 grep finds only a log comment and an error message.
- [x] **T3.6.** Names (2.2.10): rename `createSchema`, `updateSchema`, `querySchema`, `simpleQuerySchema` to `createBodySchema`, `updateBodySchema`, `listQuerySchema`, `queryParamsSchema` (mechanical, all modules); `BASE_SCHEMA_CONTENT` to `SOFT_DELETE_FIELDS` is done in C4 with `createBaseSchema`. Interfaces get the `I` prefix where this ticket adds one.
- [x] **T3.7.** Commit C3 (`refactor(core-persistence): runner, id shape, layering`). Run the harness with `PERF_REPORT` and confirm that the number of queries per screen is not higher than `baseline-main.json`.
  Note: the harness gives the same query count, status and plan stages as `baseline-main.json` on all eight screens.

## C4. Behavior

- [ ] **T4.1.** Base schema (AC7, AC8, §4.1).
  1. `core/persistence/base.schema.ts`: `createBaseSchema(definition, options)` with `timestamps`, `createdBy`, `updatedBy`, `versionKey: 'version'` and the common `toJSON` (no `optimisticConcurrency`, no global plugin); every one of the 22 model files uses it; a child schema gets `_id: false` only where neither the backend nor the frontend reads the element's id (grep for each schema).
  2. Move `core/logging/request-context.ts` to `core/context/request-context.ts` (update its importers) and add `actorId`, set by `authMiddleware` after the token is verified; read by the repository in `create`, `updateById`, `updateOne`, `updateMany`, `bulkWrite` and upserts; `null` in jobs and webhooks.
  3. Every repository update adds `$inc: { version: 1 }` and uses `returnDocument: 'after'`.
  4. `SOFT_DELETE_FIELDS` (`deletedAt: null`, `deletedBy`) replaces `BASE_SCHEMA_CONTENT`; `Payment` and `CreditLog` drop their own `createdAt`; the five score fields become one shared sub-schema used by `attempt.scores` and `speakingsession.result`; `BASE_SCHEMA_OPTIONS` is deleted.
  5. Write `tests/persistence/base-model.test.ts` (AC7, AC8: every model has the fields, no child schema has them, the actor comes from the request context and is `null` in a job), `versioning.test.ts` (the renamed key with `$inc`, a filter and `save()`) and `partial-index.test.ts` (a document without `deletedAt` is constrained like `null`, a deleted one is not).
  Done when these tests are green and the seed script still runs (the owner runs it).
- [ ] **T4.2.** Lists (AC4, AC5, AC6, §4.2, §4.3).
  1. `core/persistence/list.ts`: `defineList` with its Zod schema, whitelist, inferred type, `LIST_LIMIT`, and the `_id` tie-breaker.
  2. `repository.list`, `repository.listAll` (declared cap), cursor encoding and decoding, `limit + 1` for `hasNext`, the `where` of the server combined with `$and` last.
  3. Convert the 12 `getList` and 2 `getAll`, the 8 `paginate` callers, the 14 `findMany` calls in services, `AccountService.getList` (a page and no unbounded read), and the 7 sites that use `QueryBuilder.populate`. Each list declares `filters`, `sortable`, `defaultSort` and, where the document is large, `select`; the history list does not declare `scores.overall` as sortable.
  4. Delete `QueryBuilder`, `castValue`, `base.validation.ts` query fields and `mongoose.util.ts` when nothing uses them.
  5. The response transformer gets the cursor `meta`.
  6. Write `tests/persistence/list.test.ts` (D1 with a deterministic tie, D13, D17, AC4), `cursor.test.ts` (AC5) and rewrite `query-filters.test.ts` against `list` (AC6).
  Done when `list.test.ts`, `filters.test.ts`, `cursor.test.ts` and `validation.test.ts` are green and the snapshots of `response-shape.test.ts` show only the changes of 2.3 (the default order, `requestId`); the offset `meta` keeps `hasNext` and `hasPrev`.
- [ ] **T4.3.** Safe writes and time limit (AC11, AC19, §4.5): `updateMany` returns `{ matched, modified }`, `updateMany` and `hardDeleteMany` refuse an empty filter, `softDelete` sets `deletedAt` and `deletedBy`, `mongoose.set('maxTimeMS', env.DB_QUERY_TIMEOUT_MS)` where the connection is made, and `Aggregate.option({ maxTimeMS })` in the repository aggregations (no hook); write `tests/persistence/timeout.test.ts` (D19: a slow query stopped by a small `maxTimeMS` answers 503). Update the callers of `updateMany` (forecast service, voice-room service) for the new result. Add `DB_QUERY_TIMEOUT_MS` and `DB_AUTO_INDEX` to `env.config.ts`, `.env.example` and the configuration reference.
- [ ] **T4.4.** Errors (AC14, D22, §3.5).
  1. Catalog: every entry of `ERROR_CODES` becomes `{ code, status }` with today's code string; add `SERVICE_UNAVAILABLE: { code: 'SYS_004', status: 503 }`.
  2. `AppError(error, message, errors?, { cause }?)`; no status argument; the unused `isOperational` is removed.
  3. Rewrite the 173 `new AppError(` calls module by module, choosing for each of the 142 without a code the most specific existing code; `authMiddleware.hasPermission` uses `PERMISSION_DENIED`. Code that compares `errorCode` reads `.code`. Run the module tests after each module.
  4. `errorMiddleware`: `toAppError(err)` then one render step, as in 3.5 (body errors by `err.type`, timeouts by code 50 and by the network and server-selection error classes); a `500` is logged as an error with its `cause`.
  5. `requestId` in the success answer of `ResponseTransformer`; `validateMiddleware` logs at `warn` the names of the stripped keys of a write body.
  Done when `errors.test.ts` is green, no `new AppError(` passes a status (grep), and the error snapshots of `response-shape.test.ts` show only the code changes of 2.3.6.
- [ ] **T4.5.** Indexes (AC17, §6): apply the table of section 6 of the design, each change with its `explain` (history and credit history lose the `SORT`); remove the duplicate declarations (`Payment.orderCode` first; then `file`, `generatedaudio`, `question`, `session` after comparing with the output of the script); partial unique indexes use `deletedAt: null`; add `pnpm db:sync-indexes` (a script in `src/scripts`) and turn off `autoIndex` when `DB_AUTO_INDEX` is false. Done when `syncIndexes` has no failure and the harness meets AC18.
- [ ] **T4.6.** Turn each `it.fails` of C2 into `it`. Done when no `it.fails` is left and `pnpm test` is green.
- [ ] **T4.7.** Measure and report (AC18, AC20, §8):
  1. Run the harness with `PERF_REPORT` and compare with `baseline-main.json`; write the table (before and after) in a new section 12 of the design.
  2. Write cost: 10,000 `insertMany` and 10,000 `updateOne` on `attempt`, with and without the base schema fields and the new index, median of 5 runs; if a write is more than 20 percent slower, stop and report before keeping the index.
  3. `pnpm lint` (fewer warnings), `pnpm build`, `tsc`, `pnpm test:coverage` (at least 85 percent of lines in `core/persistence`), `pnpm deps`.
- [ ] **T4.8.** Documents (AC13, AC21, §9): coding standards, layers and modules, data persistence, data dictionary, validation, error codes (mapping table, `SYS_004`, the catalog shape, deviations 4.1 and 4.2 removed), API conventions (`meta`, `requestId`), the layout index, the backlog (the error catalog of row 17 done here) and the handoff. The conventions of 2.2.3, 2.2.7 and 2.2.8 are written here. Done when every statement of those documents about `withTransaction`, `QueryBuilder`, `paginate`, `STATUS.DELETED`, `BASE_SCHEMA_CONTENT` and `session` is corrected (grep).
- [ ] **T4.9.** Frontend (2.3): the list of changes (`sortBy` values, the default order, the error answers) goes to the owner as a short note; the frontend change is a separate commit in `speprove-fe` and is not made here without the owner's word.
- [ ] **T4.10.** Commit C4 (`refactor(core-persistence): list, cursor, base schema, error catalog, indexes`).

## After the ticket

- [ ] **T5.1.** The owner reads the result and the table of T4.7. The owner decides the question 7.6 (rebase or merge `main` into `refactor/billing`); the assistant does not run it before that.
- [ ] **T5.2.** Billing branch, after the base is merged: bring it up to date, apply the conventions, remove `legacyRefundPoints`, `fallbackAction`, `billing:migrate` and `billing:check`, one commit; the owner does the manual checks M1 to M8.
- [ ] **T5.3.** Next tickets in order: `core-runtime`; the module tickets with their own model review, status strings and field renames (account and auth, content and tts, file and S3, notification, voice-room, assessment, practice last).

## Risks while working

- T3.1 and T3.3 touch almost every service; run the full suite after each module and keep each module in one working step.
- If a task shows that the design is wrong (for example `transactionAsyncLocalStorage` loses a write), stop, write the finding in the design, and ask the owner before going on.
- The disk has 1.5 GB free: no Docker build, no large dataset; the harness data is dropped at the end of each run.
