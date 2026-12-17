# Practice and Assessment: Tasks

> Status: draft for approval. Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Branch `refactor/practice-assessment`. Each group below ends in a state where `pnpm check`, `pnpm deps` and `pnpm test` pass, so it can be one commit by meaning (Conventional Commits, no attribution trailer). Do not commit unless the owner asks.
> Rules for every task: no code comments in `src` or tests; enums as `as const` plus a derived type, UPPER_SNAKE values; helper functions in the folder's `*.util.ts`; field bounds from one `*_LIMITS` constant, identical in model and Zod; shared `ERROR_CODES` first; never read `.env`, never run `pnpm db:seed`, never touch cloud databases.
> `[BE]` is `speprove-be`, `[FE]` is `speprove-fe` (edited only after the owner approves the file list in design section 3).

## Group 1. Tests of the current behavior (AC12, AC26)

- [x] 1. [BE] Read `speech.mapper.ts`, `evaluator-prompt.builder.ts`, `evaluator-response.parser.ts`, `rule-based-scorer.service.ts` and `attempt.mapper.ts`, and list the exact inputs and outputs that must stay the same. Write the list into a short note at the top of the test file. (AC12)
- [x] 2. [BE] Fixtures are small objects built by hand from the provider types inside each test file (not recorded from a paid call): an Azure result with six words and pauses, a Whisper result, a valid and an invalid LLM answer. (AC12)
- [x] 3. [BE] `src/modules/assessment/speech.mapper.test.ts`: fixtures to `toSpeechAnalysis`, `buildDisplayTranscript`, `buildScoringTranscript`; pin the full `fluencyMetrics`, `pronunciationCandidates.scores`, the display words and both transcripts (the other candidate fields have no reader, see design 2.8). (AC12)
- [x] 4. [BE] `src/modules/assessment/adapters/evaluator/evaluator-prompt.builder.test.ts` and `rule-based-scorer.service.test.ts`: the prompt text and the band result for the fixtures, as snapshots stored in the repo. (AC12)
- [x] 5. [BE] `tests/integration/practice/scoring-flow.test.ts` (in-memory MongoDB, fake STT, Azure and LLM providers): run the current three-job flow for one practice answer and one mock test of the smallest type; assert the stored `scores`, statuses, the session `result` and the number of provider calls. (AC12, AC21)
- [x] 6. [BE] `pnpm test` passes (74 files, 609 tests) with `--maxWorkers=2`: each integration file starts an in-memory MongoDB of about 200 MB, and the full parallel run filled the disk of the developer machine. `pnpm lint` has no errors; `pnpm check` already fails on `main` for about 60 files outside this ticket, and the files of this ticket pass Prettier. All new tests pass on the unchanged code. Commit message suggestion: `test(practice): pin the scoring behavior before the refactor`.

## Group 2. Names, models, statuses, snapshot (AC1 to AC8, AC5a)

### content (small additions the practice side needs)

- [x] 7. [BE] `content/question/question.dto.ts`: add `topicId` and `parentId` to `QuestionSummaryDto`. `question.service.ts`: add `getSummaries(ids)` (one `find` with the same populate as `getSummary`, the `isOfferedQuestion` filter, order of `ids`, `NOT_FOUND` when any id is missing or hidden). Export nothing new from `content/public.ts` beyond the DTO type that already exists. Unit test for order, missing id, hidden id. (AC4)
- [x] 8. [BE] Verify the hidden rules in `question.util.ts` (`isOfferedQuestion`) and `forecast-topic.service.findInactiveLinkIds`; write them as a table in the test file. (AC5a)
- [x] 9. [BE] (done with new signatures: `getRandomTopics(forecastId, excludeTopicIds, limit, minQuestions)` and `getRandomPart2Question(forecastId, excludeQuestionIds, minPart3Questions)`; the mock test service passes the new arguments, but the stored link ids of old sessions no longer exclude anything until task 26 rewrites the creation) `content/forecast-topic/forecast-topic.repository.ts` and `forecast-question.repository.ts`: replace `getRandom`, `getRandomPart1Questions`, `getRandomPart2Question`, `getRandomPart3Questions` by eligibility aggregations (design 2.6): offered content only, candidates counted in the database, exclusion by bank ids (`topicId`, `questionId`), `$sample` after the filter, `$sort` by `order` kept for the chosen questions. Services throw `BUSINESS_RULE_VIOLATION` when fewer documents than requested are returned. (AC5a)
- [x] 10. [BE] Integration tests in `tests/integration/content/`: a topic with too few questions is never chosen, a hidden question is never chosen, a cue card with too few Part 3 questions is never chosen, too few candidates gives the error, and the aggregation uses an index (`explain`). (AC5a, AC8)

### practice models

- [x] 11. [BE] Rename `practice/mock-test/speaking-session.*` to `mock-test.*`, class and token names per design 2.2, route `main/routes.ts` to `/mock-test`, `TOKENS.IMockTestRepository`, DI file. `git mv` keeps the history. (AC1)
- [x] 12. [BE] `practice/attempt/attempt.constants.ts` and `practice/mock-test/mock-test.constants.ts`: string statuses, the transition tables, `MOCK_TEST_TYPE`; delete `SPEAKING_SESSION_MODE`, `ANALYSIS_PROFILE`, `MAX_RETRY`. (AC3)
- [x] 13. [BE] `attempt.model.ts`: new shape (design 2.3), question snapshot sub-schema with bounds from a `*_LIMITS` constant (verify what `question.constants.ts` already exports), indexes, `idempotencyKey`, `reconcileTries`. Stop re-exporting analysis types from `assessment`. (AC2, AC4, AC8, AC13)
- [x] 14. [BE] `mock-test.model.ts`: `items`, `result` with `byPart`, `confidence`, `estimated`, `rescoreCount`, `failures`; remove `questions`. (AC5, AC21)
- [x] 15. [BE] Transition functions in the two repositories (state-conditional `updateOne`, `null` when not allowed) and their unit tests, one test per transition and per rejected transition. (AC3)
- [x] 16. [BE] `AttemptService`: `submit` takes `{ questionId, audioFileId, mockTestId? }`, builds the snapshot with `getSummaries`, no call to `ForecastQuestionService.getDetails`; `listPracticeHistory` (filter `mockTestId: null`) replaces `getList`; leaderboard by `questionId` with the visibility check; remove `delay()` between attempt and mock test. (AC2, AC4, AC6, AC7)
- [x] 17. [BE] `MockTestService.create`: use the eligibility selectors, build `items` with one `getSummaries` call, charge in the same transaction after selection; `getCurrentQuestion` reads the stored items; `getDetails` reads items and attempts without populates into `content`. (AC4, AC5, AC5a, AC6)
- [x] 18. [BE] Update validation and DTOs (`attempt.validation.ts`, `attempt.dto.ts`, `attempt.mapper.ts`, `mock-test.*`): renamed fields, no `mode`, `summary`, `question`. (AC2)
- [x] 19. [BE] Integration tests: practice history never contains mock test attempts (AC7), a test is unchanged after its question is edited or hidden (AC6), a hidden question's leaderboard answers 404 (AC6), index plans with `explain` (AC8), unique indexes on `{ mockTestId, order }` and `{ mockTestId, questionId }`. (AC6, AC7, AC8)
- [x] 20. [BE] Adapt the group 1 tests and `tests/integration/billing/callers.test.ts` (it uses `SpeakingSessionService`, `SpeakingAnalysisService.refundAttempt`, `forecastQuestionId` and `mode`) to the renamed fields without changing what they assert about scores and ledger rows. Run `pnpm check`, `pnpm deps`, `pnpm test`. Commit suggestion: `refactor(practice): one Attempt, MockTest rename, question snapshot, eligible mock test selection`.

## Group 3. The `assessment` module (AC9 to AC11, AC22 part, AC23)

- [x] 21. [BE] Create the folders of design 2.1 and `assessment/public.ts` (exports `AssessmentService`, `AssessmentListener`, DTO types, `SCORING_FAILURE`, `STAGE`). (AC9)
- [x] 22. [BE] `analysis/attempt-analysis.model.ts` and `attempt-evidence.model.ts` with the shapes of design 2.8, repositories and interfaces, DI tokens; remove `pronunciationAssessment.raw`, `transcription.metadata`, Whisper `segments`, `azureTranscript`, `normalizedReferenceText`, N-best phonemes, syllables, per-word break and prosody feedback, `lowScoreWords`, `phonemeErrors`, `breakIssues`, `transcriptMismatch` (first search for the readers of each). (AC11)
- [x] 23. [BE] `azure-pronunciation-assessment.provider.ts` already divides ticks by `AZURE_TICKS_PER_SECOND`; pin it with a test on a fixed Azure payload (export `_mapResult` through a public method or test through the provider with a faked recognizer). No new converter. (AC11)
- [x] 24. [BE] Move the pure computation of `fluencyMetrics` to `analysis/` as a function of the stored `words`, `pauses` and `audioDurationSec`; the judge input and `getResult` use it. Test: the prompt built from stored evidence equals the group 1 snapshot. If a field cannot be reproduced exactly, stop and ask the owner before using the fallback of design 2.8. (AC11, AC12)
- [x] 25. [BE] `pipeline/stages/`: `asr.stage.ts`, `azure.stage.ts`, `judge.stage.ts` wrapping the existing providers, parser and rule-based scorer without changing them; `STAGE` constant. (AC10, AC12)
- [x] 26. [BE] `pipeline/stage-runner.ts`: order, skip `DONE` and `SKIPPED`, record `status`, times, `tries`, `errorCode`; the no-words path of AC16a (`AZURE`, `JUDGE` `SKIPPED`, bands 1, estimated, `DONE`; verify the confidence floor in `rule-based-scorer.service.ts`). (AC10, AC16a)
- [x] 27. [BE] `AssessmentService.submit` and `getResult`, `AssessmentListener`, `setListener`; `jobs/scoring.producer.ts` and `scoring.consumer.ts` (job `scoring:attempt`, `attempts: 1`, id `${attemptId}-${runs}`); remove the old producer, consumer, `speaking-analysis.service.ts`, `speaking-job.type.ts`. `main/workers.ts` starts the new consumer. (AC9, AC10)
- [x] 27a. [BE] `assessment/ports/audio-url.provider.interface.ts` and an adapter using `FileService.getDownloadUrl` from `file/public.ts`; `ASR` and `AZURE` stages call it before each provider call, including a retry; `AttemptService.submit` checks the file with `getAudioForOwner`; remove the use of `FileService.findById`, `aiAudioUrl` and `AudioFileType` in `practice`. Test: a stage run uses the URL returned at that moment (fake port returns a different URL each call). (AC14a)
- [x] 28. [BE] `practice/practice-listener.service.ts` implements `AssessmentListener` (sets `DONE`, `summary`, `duration`, `FAILED` with a placeholder failure, then `MockTestService.refreshStatus`); `practice/jobs/` gets the aggregation job with `byPart`, `confidence`, `estimated`; `MockTestService.refreshStatus` with the new constants. (AC9, AC21)
- [x] 29. [BE] `AttemptMapper.toDetailResponse` composes the attempt with `assessment.getResult`; remove direct reads of the analysis collection from `practice` (`getDetails`, `getWordAudio`). (AC9, AC11)
- [x] 30. [BE] Run `pnpm deps`: no `practice` to `assessment` cycle and `assessment` imports nothing from `practice`, `account`, `billing` or the socket server. Fix any report. (AC9)
- [x] 31. [BE] Group 1 tests pass on the new structure (same bands, same prompt). Run `pnpm check`, `pnpm deps`, `pnpm test`. Commit suggestion: `refactor(assessment): standalone module with stage runner, analysis and evidence`.

## Group 4. Failure, re-score, refund, reconciler, idempotency (AC13 to AC20)

- [x] 32. [BE] `assessment/scoring-failure.constants.ts`: `SCORING_FAILURE` codes, the stage-by-code table of requirements 4.3.1; `pipeline/classify-failure.util.ts`. Check the error shapes raised by the Groq calls in `groq-stt.provider.ts`, `groq-llm.provider.ts` and the Azure SDK, and build the table-driven test from them. A test fails for a code recorded at an unlisted stage. (AC15, AC16)
- [x] 33. [BE] Retry through the queue (`StageRetryError`, `isLastAttempt`) and timeout and breaker through `ResilienceClient` in the three adapters; a log line per try, per finished stage, per retry and per final failure. See the deviation "Retry and resilience moved to the queue and the adapters" in `design.md`.
- [x] 34. [BE] Config in `src/config/env.config.ts` (Zod, defaults) for every variable of design 2.15, `.env.example`, and use in the consumer (`concurrency`, `limiter`) and the runner. (AC15, AC20, AC23)
- [x] 35. [BE] Listener `onFailed`: `FAILED` with `failure = { stage, code, message, at }`; mock test `failures[]`. (AC16)
- [x] 36. [BE] Idempotent submit: read `Idempotency-Key` in the controller, the transaction aborts on a duplicate, return the first attempt; verify a repeated mock answer does not advance the index twice. (AC13)
- [x] 37. [BE] Safe enqueue: after the commit, errors from `assessment.submit` are logged and the attempt stays `PENDING`. (AC14)
- [x] 38. [BE] `practice/refund.service.ts` (`refundAttempt`, `refundMockTest`) with the conditional `refundedAt` update and `walletService.refund` in one transaction. (AC18, AC19)
- [x] 39. [BE] `POST /attempt/:id/rescore` and `POST /mock-test/:id/rescore` (routes, controllers, services, validation, shared error codes), delete the two `retry` endpoints and the old `retryAttempt`, `retrySession`, `checkAndRefund`. Listener refunds when a re-scored attempt fails again, and `refreshStatus` refunds a mock test whose `rescoreCount` is 1. (AC17, AC18, AC19)
- [x] 40. [BE] `practice/jobs/reconcile.*`: repeatable job, the three rules of design 2.12 with page size and limits from config, started in `main/workers.ts`. (AC14, AC20)
- [x] 41. [BE] Rewrite the refund cases of `tests/integration/billing/callers.test.ts` for the new rule (refund after the re-score fails, or after 24 hours) and keep its ledger row assertions (descriptions, keys, amounts). Tests: re-score resumes from the failed stage and finished stages are not called again; two parallel refunds produce one ledger entry; the reconciler (lost job re-queued then refunded, stuck `SCORING`, 24 hour refund) with fake time; idempotent submit; mock test failure lists each failed attempt's stage and code. (AC13 to AC20, AC26)
- [x] 42. [BE] Run `pnpm check`, `pnpm deps`, `pnpm test`. Commit suggestion: `feat(practice): classified failures, one re-score, safe refund and reconciler`.

## Group 5. Notifier, seed, documents (AC22, AC24, AC25)

- [x] 43. [BE] `practice/notifier.service.ts`: the only user of `SocketService` in `practice`; payloads of design 2.13 with the ordered stage list; remove the seven direct emits; unit test for the payloads. (AC22)
- [x] 43a. [BE] `Notifier.mockTestCompleted` and `Notifier.refunded` through `NotificationService.notifyUser` (read `notification-template.builder.ts` first and add the two templates there); call them from the aggregation job and from `RefundService` after the commit. Tests: one notification per mock test and per refund even when the job or the reconciler runs twice (idempotency key); a failing `notifyUser` does not undo the refund or the `COMPLETED` status; no notification for a finished practice attempt. (AC22a)
- [x] 44. [BE] Rewrite `src/scripts/seed.ts` for the new shapes. Do not run it; the owner reseeds. (AC24)
- [x] 45. [BE] Update the documents of AC25 in the same change: `01-ai-scoring.md`, `06-data-dictionary.md`, `03-data-persistence.md`, `05-queues-and-realtime.md`, `03-endpoint-index.md`, `02-error-codes.md`, `01-configuration-reference.md`, `docs/layout-and-index.md`, the architecture paragraph of `AGENTS.md`, a note in `architecture-refactor/design.md`, the outdated notes in `scoring-pipeline-v2/design.md`, `docs/plan/backlog.md` row 14, `docs/plan/handoff.md`, `technical-debt.md` (F21 fixed, remaining internal imports listed). Follow `docs/docs-update-guidelines.md`. (AC25)
- [x] 46. [BE] Run `pnpm check`, `pnpm deps`, `pnpm test`. Commit suggestion: `refactor(practice): notifier, seed and documents for the new model`.

## Group 6. Front end (AC27), in the front-end spec

- [x] 47. [FE] Done in the front-end spec: `speprove-fe/docs/specs/practice-assessment/tasks.md` (branch `refactor/practice-assessment`). Tick this task when that spec is complete. (AC27)

## Group 8. Revision 1: final failure, immediate refund, early stop (AC17 to AC20b)

Waits for the owner's approval of the revised `requirements.md` and `design.md` (2.11, 2.12). Order: tests first for each step, then the change.

- [x] 57. [BE] `attempt.constants.ts`, `mock-test.constants.ts`: `FAILED` has no way out (`ATTEMPT_ALLOWED_FROM[SCORING]` loses `FAILED`; `MOCK_TEST_ALLOWED_FROM[PROCESSING]` loses `FAILED`; `FAILED` is allowed from `NOT_STARTED`, `IN_PROGRESS`, `PROCESSING`); delete `ATTEMPT_RESCORE_LIMIT` and `MOCK_TEST_RESCORE_LIMIT`. Table-driven test of the transitions. (AC17, AC19)
- [x] 58. [BE] `refund.service.ts`: `failAttempt(attemptId, failure)` and `failMockTest(testId, failure)` as in design 2.11, each one transaction with the conditional update and `walletService.refund`; notifications after commit. Tests against the in-memory database: two parallel failures give one refund; a late `DONE` matches nothing; a crash simulated by a throwing wallet rolls the status back. (AC18, AC19)
- [x] 59. [BE] `practice-listener.service.ts`: `onFailed` calls the two functions; `onCompleted` only from `SCORING`; `mock-test.service.ts`: `refreshStatus` keeps only the success path. (AC18, AC19)
- [x] 60. [BE] `attempt.service.ts`: `advanceMockTest` answers `BAD_REQUEST` with a clear message when the test is `FAILED` or `COMPLETED`; test: an answer after the failure creates no attempt, no charge, no job. (AC20b)
- [x] 61. [BE] `attempt.mapper.ts` and the mock test embedding: score and analysis fields only when `DONE`. Test: a failed attempt with stored partial stages returns none. (AC20a)
- [x] 62. [BE] Delete the `rescore` routes, controllers, services, validation, `rescoreCount` in both models and mappers, `REFUND_AFTER_MS` and the 24 hour rule of `reconcile.service.ts`; the stuck rule and `JOB_LOST` call the new functions. Update the route inventory snapshot. (AC17, AC20)
- [x] 63. [BE] Rewrite the tests that assumed a re-score (`failure-and-refund.test.ts`, `mock-test-flow.test.ts`, `callers.test.ts`, `mock-test.service.test.ts`, `practice-listener` cases). (AC26)
- [x] 64. [BE] Documents: `01-ai-scoring.md`, `02-payment-and-credit.md`, `06-data-dictionary.md`, `05-queues-and-realtime.md`, `03-endpoint-index.md`, `01-configuration-reference.md`, `02-requirements.md`, `02-test-plan.md`. (AC25)
- [x] 65. [BE] `pnpm check`, `pnpm deps`, `pnpm test`. Commit suggestion: `feat(practice): final failures, immediate refund and early stop of a mock test`.
- [x] 66. [FE] Follow in the front-end spec: remove the rescore button and mutations, add "try again" for a failed practice attempt, handle the mock test `FAILED` event in the room. (AC27)

## Group 7. Verification

- [x] 53. [BE] Walk through AC1 to AC27 against the code and tests; list for each AC the test that covers it in the summary. (all)
- [x] 54. [BE] Search the code base for `SpeakingSession`, `speaking-session`, `forecastQuestionId`, `analysisMeta`, `SPEAKING_SESSION_MODE` and the old job names: no match left. (AC1)
- [ ] 55. [BE and FE] Manual check by the owner after emptying the four collections (`attempts`, `mocktests`, `attemptanalyses`, `attemptevidences`; no full `db:seed`), a flush of the BullMQ keys of the Redis prefix (not run by the assistant): a practice answer to `DONE`, a mock test of the smallest type to `COMPLETED`, a forced provider failure to `FAILED` with an immediate refund and no score shown, a mock test stopped at the first failed answer with one refund, and the no-speech case to `DONE` with bands 1. (AC16a, AC18, AC19, AC20a)
- [x] 56. Final summary to the owner: what was done per AC, what is left (the debts F30 and F31, the pipeline tickets), and what the owner must run (reseed, flush).
