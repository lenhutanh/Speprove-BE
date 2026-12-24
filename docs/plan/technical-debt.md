# Technical Debt Register

Known weaknesses of the code and the process, how bad each one is, and what is planned. The findings `F1` to `F29` come from the code audit in [section 11 of the architecture refactor design](../specs/architecture-refactor/design.md); the status column says whether each was checked again on the branch this document ships with.

## 1. How to Read It

| Column | Meaning |
| :--- | :--- |
| Impact | `High`: money, security, data loss or a failure users see. `Medium`: wrong behavior in a rare case, or a cost that grows. `Low`: maintainability only |
| Status | `Open (checked)`: re-verified on this branch. `Open`: from the audit, not re-checked. `Fixed`: gone on this branch |
| Plan | The ticket that removes it, named as in [the backlog](./backlog.md). `After defense` means a conscious decision to defer |

1.1. Impact is the author's assessment, not a measurement.
1.2. A pull request that removes an entry deletes its row and says so in its description.

## 2. Correctness and Security

| ID | Debt | Impact | Status | Plan |
| :--- | :--- | :--- | :--- | :--- |
| F2 | The PayOS webhook controller returns `200` for every outcome, so a failed or forged webhook is never retried and is visible only in logs | High | Open (checked) | `fix/webhook-and-http-errors` |
| F13 | Routes that change or list data without a permission check: credit package creation (the vocabulary routes check a permission since `feat/question-bank`; forecast question import and forecast topic import need `FORECAST:UPDATE` since `feat/forecast-catalog`) (`PUT /voice/:id` needs `VOICE:UPDATE` since `feat/voice-catalog`); other checks are commented out (`GET /account/me`, forecast list). See the [endpoint index](../08-integration-contracts/03-endpoint-index.md) | High | Open (checked) | `fix/route-permissions` |
| F6 | A foreign resource answers `403` with an explicit message instead of `404`, so a caller can learn which ids exist | Medium | Open | `fix/route-permissions` (`assertOwner`) |
| F7 | Room PIN stored in plain text, compared with `!==`, no limit on attempts | Medium | Fixed: a random invite code of 128 bits replaced the PIN | `feat/voice-room-redesign` |
| F12 | The access token cookie uses `sameSite=none` in production and there is no CSRF defence | Medium | Open (checked) | `refactor/account-auth` |
| F11 | One session per user: signing in on a second device logs out the first | Medium | Open (checked) | `refactor/account-auth` (only if multi-device is wanted) |
| F19 | JWT signed with HS256 and a shared secret | Low | Open | After defense |
| F16 | SSML is built from text without escaping; the class is not used today | Low | Open | `refactor/content-tts-file` |
| F17 | `seed.ts` deletes collections and creates a super admin with a fixed password | High | Open | `chore/seed-split` |
| F3 | The username is the part of the email before `@` and unique, so a second user with the same local part cannot register; `verifyRegister` turns the failure into a `500` | Medium | Open | `fix/webhook-and-http-errors` |
| 2.1 | Registration, OTP verification and forgot password are not rate limited; an OTP has no attempt limit | High | Open (checked) | `refactor/account-auth` |
| 2.2 | Errors thrown without an `errorCode` carry `SYS_001`; `hasPermission` answers `403` with `SYS_001` ([error codes](../08-integration-contracts/02-error-codes.md), section 4) | Medium | Open (checked) | `fix/webhook-and-http-errors` |
| 2.3 | Bull Board has no authentication (only mounted outside production) | Low | Open (checked) | After defense |

## 3. Money and Data Integrity

| ID | Debt | Impact | Status | Plan |
| :--- | :--- | :--- | :--- | :--- |
| F22 | Charge, grant or refund plus the ledger write is copied in six places | High | Open | `refactor/credit-single-path` |
| F5 | A practice charge records the question id as `refId`, not the attempt id | Medium | Open (checked) | `refactor/credit-single-path` |
| F23 | Payment `CANCELED` is never set; `EXPIRED` is set only when someone reads the payment; no job sweeps expired payments | Medium | Open | `refactor/billing-wallet` |
| 3.1 | A scoring failure is refunded only after the user presses retry once; if the user never retries the credit is not refunded and there is no reconciler | Medium | Open (checked) | `fix/demo-path` (reconciler job) |
| F15 | 75 secondary indexes, 8 redundant by prefix, and a duplicate on `Payment.orderCode` | Low | Open | `refactor/content-tts-file` |
| F4 | The "recent sessions" query has no sort | Low | Open | `fix/webhook-and-http-errors` |
| 3.3 | An attempt is charged in a transaction, then its first job is added after the commit with no error handling. If Redis or the queue fails at that moment the credit is gone and the attempt stays `PENDING`; nothing refunds it | High | Open (checked) | `fix/resilience` |
| 3.4 | Scoring stages retry every error 3 times (no `UnrecoverableError`), including errors that never fix themselves; a manual retry adds 3 more. Each retry is a paid call to Groq or Azure | High (cost) | Open (checked) | `fix/scoring-retry-policy` and the scoring v2 design |
| 3.2 | Payment fields `webhookVerified` and `retryCount`, and `CreditLog.descriptionKey` and `descriptionMetadata`, are written or defaulted and never read | Low | Open | `refactor/billing-wallet` |
| 3.6 | `BaseRepository.bulkWrite` passes no `runValidators` to `updateOne` and `updateMany` operations, so their `required`, `enum`, `min` and `max` rules are skipped (an upsert with a value past its `max` is saved). `updateOne` and `updateMany` of the base set it; `insertOne` and `replaceOne` are validated by Mongoose. A `replaceOne` operation also gets no `updatedBy`, and the method answers `unknown`, so a caller cannot read the counts. Found on 2026-12-15 during `feat/forecast-catalog`; inputs pass Zod first, so no bad data is known | Medium | Open (checked) | a base persistence ticket |
| 3.5 | Sign-up by email (`AuthService.verifyRegister`) calls `AccountService.createUser` outside a transaction: the account is created with the free balance, then the `CreditLog` row is written separately, so a failure in between leaves a balance without its ledger row. Google sign-in calls the same method inside a transaction. Fix: `createUser` runs its own `transactionRunner.run`, which joins the Google sign-in transaction (found on 2026-12-06 during `refactor/core-persistence`) | High | Open (checked) | `refactor/account-auth` |
| 3.7 | Every final scoring failure is refunded, including one caused by the learner's own file (empty or unreadable audio). Until a gate rejects such a file before the charge, a learner can submit bad files and get the answer refunded, each time costing provider calls. `POST /attempt` has no rate limit of its own | Medium | Open | A file check before the charge (new ticket), then refund only system failures |

## 4. Structure and Maintainability

| ID | Debt | Impact | Status | Plan |
| :--- | :--- | :--- | :--- | :--- |
| F1 | About 40 `.populate()` calls reach into another module's collections (55 `populate` lines outside models today) | Medium | Open (checked) | `refactor/module-layout` and the module refactors |
| F8, F9, F28 | Circular dependencies hidden with `delay()`; a service imports another module's model; `account` imports types from `auth` | Medium | Open | module refactors |
| F30 | Forecast content has no minimum: a forecast can be published with one question, a topic can have one question, a cue card one Part 3 question. `order` is set once at import and no endpoint or screen can change it (`@dnd-kit` is installed in the front end and unused) | Medium | Open | after `refactor/practice-assessment` (which only makes mock test creation check eligibility): minimum counts on publish, an endpoint to reorder questions in a topic, cue card or category, then the admin screen |
| F31 | Practice has no way to choose a topic and draw random questions inside it; mock tests are random only (by design) | Low | Open | a product decision, a separate ticket |
| F32 | `RuleBasedScorer` computes a weighted average that can fall a hair below an exact threshold: a base score of 82, 36 or 18 gives band 6, 2 and 1 instead of 7, 3 and 2 (`0.45*18 + 0.35*18` divided by `0.8` is 17.999...). Found while pinning the behavior in `refactor/practice-assessment` | Low | Open | fix with the scoring rules ticket; the pinned tests use values away from the thresholds |
| F33 | `EvaluatorResponseParser._findFuzzySpan` accepts the first window as the best match even when its similarity is below the threshold, so an LLM span that is not in the transcript is aligned to the first words instead of being `unmatched` | Medium | Open | fix with the scoring rules ticket; no test pins it |
| F21 | `SpeakingAnalysisService` has 12 constructor parameters, 7 socket emits and hard-coded provider names | Medium | Fixed: replaced by `AssessmentService` and `StageRunner`; `Notifier` is the only socket sender in `practice`. Still open: `practice` imports `VoiceService`, `ForecastService`, `ForecastTopicService`, `ForecastQuestionService` and `database-error.util` directly (`pnpm deps` warnings) | `refactor/practice-assessment` |
| F25 | 23 functions over complexity 12, 12 over 70 lines, 8 with more than 5 parameters | Medium | Open | module refactors |
| F20 | Upload runs ffmpeg and two Cloudinary uploads inside the HTTP request; temp names use `Date.now()` | Medium | Fixed | `refactor/file`: direct upload with presigned URLs, no ffmpeg |
| F24 | `AccountService.getList` reads the model without pagination; `getById` selects `+password` | Medium | Open | `fix/route-permissions` |
| F26 | AI vocabulary extraction cost an LLM call per qualifying attempt and its output was not reliable | Low | Fixed | `feat/question-bank`: removed |
| F10 | Worker concurrency 1 and one queue for all scoring stages | Medium | Open (checked) | After defense |
| 4.3 | Upload goes through the server: the file is held in memory (audio up to 50 MB), written to a temporary file, converted by ffmpeg, read back twice and uploaded twice to Cloudinary, all inside the HTTP request; no rate limit and no timeout on ffmpeg or Cloudinary (F20) | High | Fixed | `refactor/file` (section 8.1) |
| 4.4 | Question and word audio is generated on demand inside the request when it is not cached; two parallel requests for the same text both generate and the second hits the unique `cacheKey` without handling | Medium | Open (checked by reading) | `fix/resilience` |
| 4.6 | Zod 4 deprecated calls still in use: `.merge(idParamSchema)` in `question.validation.ts`, `vocabulary.validation.ts`, `attempt.validation.ts` (use `.extend(idParamSchema.shape)`), and `z.nativeEnum` in `attempt.validation.ts`, `speaking-session.validation.ts` (use `z.enum`). They work today and go away in a later Zod major (the forecast module moved in `feat/forecast-catalog`) | Low | Open (checked) | each module ticket |
| 4.5 | Five modules return repository results without a mapper (`group`, `permission`, `permission-group`, `topic`, `question`; `voice` has its mapper since `feat/voice-catalog`), so their answers carry `createdBy`, `updatedBy`, `version` and the soft delete fields, and the public name of the id changed from `_id` to `id` with the id shape of the core persistence ticket. The web app does not read `_id` from them | Low | Open (checked) | each module ticket adds its mapper |
| 4.1 | 169 uses of `any`, 15 `eslint-disable` or `@ts-ignore`, 211 lint warnings | Medium | Open (checked) | each refactor ticket lowers the count |
| 4.2 | 24 flat modules; the target is ten modules and a `core` ([layout](../specs/architecture-refactor/design.md), section 2) | Medium | Open | `refactor/module-layout` |

## 5. Operations and Process

| ID | Debt | Impact | Status | Plan |
| :--- | :--- | :--- | :--- | :--- |
| 5.1 | The CI workflow has never run on GitHub; the frontend has no CI | High | Open | `ci/quality-gates` |
| 5.2 | No staging environment, no automatic deploy, no rollback, no alert on `/health` | High | Open | `ci-cd-staging` |
| 5.3 | `ROLE=worker` (workers in a separate process) is blocked because `SocketService.emit` does nothing without the in-process server | Medium | Open (checked) | After defense (needs the Socket.io Redis adapter) |
| 5.4 | Coverage is low: 22.03 percent of the lines (core modules about 20.4 percent, target 50). There is still no static analysis service (waiting for the public or private decision) | Medium | Open (checked) | each refactor ticket adds the tests of its criteria; static analysis in `ci/quality-gates` |
| 5.5 | The Docker image has not been built and scanned in this environment | Medium | Open | `ci-cd-staging` |
| 5.7 | Resilience: timeouts are missing for the Azure Speech SDK, Brevo and MongoDB queries (the base `aggregate` sets `maxTimeMS`, but `findOne`, `findMany` and `count` do not); no circuit breaker and no bulkhead for any provider other than Edge TTS (timeout, breaker and bulkhead since `refactor/tts`) | Medium | Open (checked) | `fix/resilience` |
| 5.8 | No load test, so capacity is unknown. Not measured yet: time of the Azure assessment against the length of the answer, effect of bcrypt on the thread pool, behavior when Redis is down | Medium | Open | `test/load-k6` |
| 5.6 | Acceptance criteria with a test: 12 of 64 ([requirements](../01-introduction/02-requirements.md), section 5) | High | Open | each ticket adds the tests of its criteria |

## 6. Fixed on This Branch

| ID | Debt | How |
| :--- | :--- | :--- |
| F14 | Two files registered the model `ForecastTopic` | The unused duplicate was removed |
| F18 | Swagger globs pointed to missing paths | Swagger was removed |
| F27 | `.env.example` lacked Redis variables | `.env.example` lists every variable |
| F29 | `REDIS_URL` was ignored | The Redis options are built from the URL |
| 6.1 | Dead code, unused imports, the event bus and the `redis` package | Removed in `chore/remove-dead-code` |

## 7. Order of Work

7.1. First the entries that touch money and access (F2, F13, F22, F5), because they are the likeliest to hurt a user.
7.2. Then the process entries (5.1 to 5.4), because they gate delivery and are cheap.
7.3. Then the structure entries, one module at a time, each with the tests of its criteria.
7.4. Entries marked `After defense` are kept here as the roadmap.

## 8. Notes for Later Decisions

8.1. **Direct upload.** Done in `refactor/file` with presigned S3 URLs. The conversion to 16 kHz mono WAV for Azure is not done anywhere yet and belongs to `refactor/practice`. The original note:  The file could go from the browser straight to Cloudinary with a signed upload, as with a presigned S3 URL. The conversion to 16 kHz mono WAV (for Azure) and to MP3 (for playback) is still needed, but it can run in a queue job after the upload instead of inside the request. Steps: the backend signs the upload with a preset that limits size and format; the browser uploads; the browser calls a completion route; a job probes the file, converts it, uploads the two derivatives and marks the file ready. Costs: a "converting" state, cleanup of orphan files, content checks moved to the worker. Whether Cloudinary itself can produce the required WAV with loudness normalization has not been checked. Decide after the load test shows how bad the current path is.
8.2. **Retry policy.** Retry only transient errors (timeout, `429`, `5xx`, network); stop at once on permanent errors; allow one retry for invalid LLM output; add jitter; cap the paid calls per answer; log stage, provider and attempt number for each call so the cost can be seen.
8.3. **Load test.** Use k6 on staging with fake providers (no paid calls): public reads, parallel login, parallel upload, bulk answer submission, parallel payment webhooks. The numbers fill NFR-01, NFR-05 and NFR-06.
8.4. **Circuit breaker.** A library such as `cockatiel` (retry, circuit breaker, bulkhead, timeout) or a small wrapper behind the provider interfaces; not decided.
