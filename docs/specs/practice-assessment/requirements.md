# Practice and Assessment: Requirements

> Status: draft for approval. Ticket: backlog row 14, branch `refactor/practice-assessment`.
> Builds on [architecture-refactor](../architecture-refactor/design.md) section 4.4 and R5, and on the `WalletService` of `refactor/billing`. Where this spec differs from that design, this spec wins and the difference is listed in "Decisions that change the earlier design" below.
> **Revision 1 (2026-12-17, owner's decision):** a scoring failure is final and refunded at once; there is no re-score. A failed answer stops a mock test early. AC17 to AC20 are rewritten, AC20a and AC20b are new. The first version (one re-score, refund after the re-score or after 24 hours) is replaced.
> Scoring pipeline v2 (audio gate, speech features, evidence-based LLM scoring) is **not** part of this ticket. It follows in separate tickets that build on the structure made here.

## 1. Goal

Make the learner-activity and scoring code clean before the new pipeline is added: one clear model for an answer (`Attempt`) used by both practice and mock test, a `MockTest` that groups attempts, question text stored with the answer, and a separate `assessment` module that is told to score and reports back through a listener. Give scoring a closed life cycle: at most one automatic retry of a stage, a recorded failure with a cause, and an immediate refund when a failure is final, with no re-score.

The behavior that learners see (scores, feedback, credits) must stay the same except where an acceptance criterion says otherwise.

## 2. Roles

- **Learner**: practices single questions and takes mock tests.
- **Maintainer**: the owner who extends the pipeline and runs the system.

## 3. User stories

- **US1.** As a learner, I want my practice history for a question to show only my practice answers, so that answers from my mock tests never appear there.
- **US2.** As a learner, I want a finished mock test to look the same later, even if an admin edits or hides the questions, so that my result stays meaningful.
- **US3.** As a learner, when scoring fails because of a fault in the service, I want my credits back at once and a clear reason, so that I never pay for a result I did not get, and I can try again whenever I choose.
- **US4.** As a learner, I do not want my credits stuck when a submitted answer is never scored, so that a crash between charging and queueing cannot cost me money.
- **US5.** As a maintainer, I want `assessment` to stand alone (it does not import `practice`, `account`, `billing` or the socket server), so that the pipeline can change without touching learner code.
- **US6.** As a maintainer, I want every scoring stage to record its status, time, tries and failure cause, so that cost and faults can be seen and re-scoring can resume from the failed stage.
- **US7.** As a maintainer, I want typed places for evidence, features and judgements in the analysis record, so that the new pipeline fills them without another schema change.

## 4. Acceptance criteria

### 4.1 Naming and data model

- **AC1.** WHEN the code base is searched THEN `SpeakingSession` and `speaking-session` no longer appear: the folder is `practice/mock-test`, the model is `MockTest`, the route is `/api/v1/mock-test`, and the job, constant and DI names follow. _(BE; FE follows, see AC27.)_
- **AC2.** WHEN an answer is stored THEN it is one `Attempt` for both practice and mock test. `mockTestId` is `null` for practice. The fields `mode`, `analysisProfile`, `analysisVersion` and `analysisMeta` are removed, `speakingSessionId` becomes `mockTestId`, `forecastQuestionId` becomes `questionId`, and `scores` becomes `summary` (bands, overall, confidence, estimated flag, scoring version, transcript preview).
- **AC3.** WHEN a status is read or written THEN `ATTEMPT_STATUS` (`PENDING`, `SCORING`, `DONE`, `FAILED`) and `MOCK_TEST_STATUS` (`NOT_STARTED`, `IN_PROGRESS`, `PROCESSING`, `COMPLETED`, `FAILED`) are string constants, every change goes through a transition function with a state-conditional update, and an invalid transition is rejected. Tests cover each transition.
- **AC4.** WHEN an `Attempt` or a `MockTest` item is created THEN the question is copied into a `question` snapshot (content, part, topic id and name for Part 1, category and bullet points for Part 2, parent id and content for Part 3) by one batched call to the public API of `content`. WHEN the attempt is later listed, read or scored THEN no call to `content` is made.
- **AC5.** WHEN a mock test is created THEN `MockTest.forecastId` is used only to pick questions. `items` is a flat list of `{ order, part, questionId, question }`, and the result screen reads the snapshot.
- **AC5a.** WHEN a mock test is created THEN only offered content is picked (topic, cue card and questions that are not hidden), and a topic is a candidate only if it has at least the number of offered questions the test needs from it (`MOCK_TEST_QUESTIONS`), and a cue card only if it has at least the number of offered Part 3 questions the test needs. The candidates are found in the database in one aggregation per Part, not by loading rows and counting in code. WHEN, after the random choice, fewer topics or cue cards than needed exist THEN creation fails with a shared error code before any credit is taken, and no `MockTest` is created. The numbers in `MOCK_TEST_QUESTIONS` are fixed product values chosen by the owner, not a rule of the exam.
- **AC6.** WHEN a question is edited or hidden after a mock test was created THEN the mock test is unchanged. WHEN the question is hidden THEN its practice page is not reachable, and the leaderboard endpoint for it answers 404 after one visibility check.
- **AC7.** WHEN practice history is requested THEN the only repository method used is `listPracticeHistory`, which always filters `mockTestId: null`. An integration test proves that attempts of a mock test never appear.
- **AC8.** WHEN the leaderboard is built THEN it groups by `questionId`. The indexes are `{ userId, questionId, mockTestId, createdAt }` for history, `{ questionId, status, isPublic, summary.overall }` for the leaderboard, unique `{ mockTestId, order }` and unique `{ mockTestId, questionId }` (partial on `mockTestId` being an ObjectId), and `{ status, updatedAt }` for the reconciler. Each is checked with `explain`.

### 4.2 The `assessment` module

- **AC9.** WHEN `practice` needs a score THEN it calls `assessment.submit(...)` with plain data, and `assessment` reports through an `AssessmentListener` interface that it defines and `practice` implements (`onStageChanged`, `onCompleted`, `onFailed`). `practice` reads stored results through `assessment.getResult(attemptId)`. `assessment` imports nothing from `practice`, `account`, `billing` or the socket server, and `dependency-cruiser` reports no `practice` ↔ `assessment` cycle.
- **AC10.** WHEN a stage runs THEN `AttemptAnalysis.stages` records, per stage, `status`, `startedAt`, `finishedAt`, `durationMs`, `tries` and `errorCode`. A stage `status` is `PENDING`, `RUNNING`, `DONE`, `FAILED` or `SKIPPED`. The stages of this ticket are the existing three (speech recognition, pronunciation assessment, evaluation) under the names `ASR`, `AZURE` and `JUDGE`. A stage name is a string from one constant that later tickets extend; the database schema does not restrict it to these three values, and the progress payload carries the ordered list of stage names so the front end draws the steps from it instead of hard-coding them.
- **AC11.** WHEN an answer is scored THEN `AttemptAnalysis` holds `versions`, `stages`, `asr` (`rawText`, `cleanText`, provider and model, confidence), `features` (typed container, empty in this ticket), and `judgements[]` (one entry per source with bands, overall, confidence, per-criterion strengths, limitations and issues). `AttemptEvidence` holds only normalized data the learner or a later feature can use: the words with `startTime` and `endTime` and punctuation, the pronunciation of each word (score, error type, expected and spoken IPA, and its phonemes with their scores), and every pause with its start, end, duration and the word it follows (no length filter; the front end and later tickets choose a threshold). Provider raw payloads (`pronunciationAssessment.raw`, `transcription.metadata`) are not stored: the front end does not read them and everything useful is already in the normalized fields. The old fields (four transcripts, `pronunciationAssessment`, `speechAnalysis` with its three untyped parts, `evaluation`, `providers`) are removed.
- **AC12.** WHEN the same stored input is scored before and after this change THEN the bands and feedback are the same: the providers, prompts and the band rules are unchanged. Tests of the current behavior are written first and pass before and after.

### 4.3 Submit, failure and refund

- **AC13.** WHEN a learner submits an answer with an `Idempotency-Key` that was already used THEN the existing attempt is returned and nothing is charged twice.
- **AC14.** WHEN the answer is submitted THEN the credit charge (reference = attempt id, already so in `WalletService`), the attempt record and the queueing are safe against a crash between them: an attempt with no job is found and re-enqueued by the reconciler, and if that cannot be done the credit is refunded (this closes technical-debt item 3.3).
- **AC14a.** WHEN a provider needs the audio THEN the URL is obtained from the public API of `file` (`getAudioForOwner` at submit, `getDownloadUrl` at each stage) just before the call, never kept in the job or in the database, so a re-queued attempt or a retry minutes later does not use an expired presigned URL. The deprecated `FileService.findById` and the field `aiAudioUrl` are no longer used.
- **AC15.** WHEN a stage raises an error THEN one function in `assessment` (`classifyFailure`, in a `*.util.ts` file) maps it to a `SCORING_FAILURE` code from the catalog in section 4.3.1, and the code decides what happens next. WHEN the code is marked retryable THEN the stage is retried once automatically. WHEN it is not THEN it is not retried. WHEN the LLM returns invalid output (`OUTPUT_INVALID`) THEN that counts as the one retry. The retry count per stage is read from configuration. Each retry waits with a jittered delay, the number of paid provider calls per answer has an upper limit, and every call logs the stage, the provider and the attempt number so the cost can be seen (technical-debt notes 3.4 and 8.2).
- **AC16.** WHEN a stage still fails THEN the attempt becomes `FAILED` and records `failure = { stage, code, message, at }`. `stage` is where it failed and `code` is the specific cause from the catalog; both are always present. The same `stage` and `errorCode` are written to `AttemptAnalysis.stages[stage]`. Every failure is a fault of the service, so the credit is refunded in the same step (AC18).
- **AC16a.** WHEN an answer passed the audio gate THEN it is always scored; there is no "user fault" failure after the credit is taken. An answer with few words or not in English is scored like any other and gets low bands, the estimated flag and a low confidence. WHEN the speech recognizer returns no words at all THEN the stages `AZURE` and `JUDGE` are recorded as `SKIPPED` and no paid provider is called, every band is set to 1 (the lowest value the current code allows, `_snapCriterionBand` clamps to 1 to 9, and the rubric anchors name Band 1 "no rateable language"), the estimated flag is set, and the attempt ends `DONE`, not `FAILED`. Such an attempt counts in the mock-test aggregation like any other. The audio gate itself (a later ticket) rejects before the credit is taken and creates no `Attempt`.

#### 4.3.1 Failure catalog

The codes are domain constants of `assessment` (`SCORING_FAILURE`), separate from the HTTP `ERROR_CODES`; they are stored on the attempt and shown to the learner through a message key, not thrown as API errors. The list below is a proposal for the owner to confirm.

Every failure carries both the **stage** where it happened and the **code**. The stages of this ticket are `SUBMIT` (charging and queueing, before any scoring stage), `ASR`, `AZURE` and `JUDGE`; later tickets add stages (for example the audio gate) and the catalog gains the codes they need.

| Code                     | Retried automatically | Stages where it can occur | Cause                                                                                           |
| :----------------------- | :-------------------- | :------------------------ | :---------------------------------------------------------------------------------------------- |
| `PROVIDER_TIMEOUT`       | yes                   | `ASR`, `AZURE`, `JUDGE`   | a provider call exceeded its time                                                               |
| `PROVIDER_RATE_LIMITED`  | yes                   | `ASR`, `AZURE`, `JUDGE`   | provider answered 429                                                                           |
| `PROVIDER_UNAVAILABLE`   | yes                   | `ASR`, `AZURE`, `JUDGE`   | provider answered 5xx or the network failed                                                     |
| `PROVIDER_AUTH_OR_QUOTA` | no                    | `ASR`, `AZURE`, `JUDGE`   | credentials rejected or quota exhausted (needs the maintainer)                                  |
| `PROVIDER_REJECTED`      | no                    | `ASR`, `AZURE`, `JUDGE`   | provider rejected the request (4xx other than 429), including a file the provider cannot decode |
| `OUTPUT_INVALID`         | yes, once             | `JUDGE`                   | the LLM output failed validation                                                                |
| `STAGE_TIMEOUT`          | yes                   | `ASR`, `AZURE`, `JUDGE`   | the stage exceeded its own time limit                                                           |
| `JOB_LOST`               | no                    | `SUBMIT`                  | the reconciler found no job for the attempt                                                     |
| `INTERNAL`               | no                    | every stage               | unexpected error in our code                                                                    |

A test fails when a code is recorded for a stage that is not listed for it. The failure of a mock test lists, for each failed attempt, its stage and code.

There is no code for a fault of the learner: such a case is stopped by the audio gate before the credit is taken (a later ticket), or the answer is scored (AC16a).

- **AC17.** WHEN an attempt ends `FAILED` THEN the state is final: there is no re-score endpoint, and no status change leaves `FAILED`. The learner submits the answer again (practice) or starts a new mock test, and the new submission is charged like any other.
- **AC18.** WHEN an attempt fails for good (a stage fails its second try or fails with a code that is not retried, the reconciler gives up) THEN, in one transaction, `status` becomes `FAILED` with `failure`, `refundedAt` is set (condition `refundedAt: null`) and a `REFUND` ledger entry is written, so a failed practice attempt is never `FAILED` without its refund and never refunded twice. The condition on `status` (`PENDING` or `SCORING`) makes a result that arrives later match nothing. Socket events and notifications are sent only after the transaction commits.
- **AC19.** WHEN an attempt of a mock test fails for good THEN, in one transaction, the `MockTest` becomes `FAILED` from `NOT_STARTED`, `IN_PROGRESS` or `PROCESSING` (condition `refundedAt: null`), `failures[]` records the failed attempt, and the credit of the whole mock test is refunded once with a `REFUND` ledger entry. The other answers of the test are not waited for: results that arrive later change neither the test nor the money. Attempts inside a mock test carry no refund state of their own. The answers of the test still `PENDING` or `SCORING` are set to `FAILED` in the same transaction, so a late `DONE` is refused. A second failed answer after the test is `FAILED` marks only its own attempt `FAILED`; the test and the money are untouched.
- **AC20.** WHEN an attempt is `PENDING` and no job exists for more than the reconciler's limit, or has been `SCORING` for more than its limit THEN the reconciler re-enqueues it or fails it through the same function as AC18 (for a mock test, AC19), so the refund is part of the failure. The limits and the number of tries are read from configuration; the starting values come from architecture-refactor section 9 and need the owner's confirmation. There is no 24 hour refund rule any more: no failed attempt waits for a refund.
- **AC20a.** WHEN an attempt is not `DONE` THEN `GET /attempt/:id` returns its status, stages, `failure` and `refundedAt`, and no `summary`, transcript, evaluation, fluency metrics, pronunciation scores or word assessments, even if some stages stored partial data. A refunded attempt never shows a score.
- **AC20b.** WHEN a mock test is `FAILED` (or `COMPLETED`) THEN `POST /attempt` for that mock test is refused with an error from the shared error codes and creates no attempt and no job. The check is the status condition of the same transaction that advances the test, so an answer submitted in the same moment as the failure either gets in before it or is refused, never charged or scored after the refund.

- **AC21.** WHEN every answer of a mock test is `DONE` THEN the result is aggregated in `practice` with the existing formula (mean per criterion inside each Part, mean across Parts, rounded to the nearest half band, overall as the mean of the four criteria), and the result stores the per-Part results (`byPart`), the overall confidence and the estimated flag. The `score-session` job and `scoringQueuedAt` guard keep working under the new names.

### 4.5 Realtime and queue

- **AC22.** WHEN a stage or an attempt changes THEN a `Notifier` sends the socket events. The event names `attempt:updated` and `mock-test:updated` stay, and the payload carries the stage statuses. The seven direct `emit` calls in the scoring service are removed.
- **AC22a.** WHEN a mock test becomes `COMPLETED` THEN `practice` creates one `MOCK_TEST_COMPLETED` notification for the learner. WHEN a credit is refunded (AC14, AC18, AC19, AC20) THEN it creates one `ASSESSMENT_FAILED_REFUNDED` notification, for a practice attempt or a mock test. Both use `NotificationService.notifyUser` with an idempotency key, are sent after the state is saved, and a failure to notify never undoes the state or the refund. A finished practice attempt and a finished answer of a mock test create no notification, and no email is sent.
- **AC23.** WHEN the worker starts THEN its `concurrency` and the rate `limiter` come from configuration (no longer fixed at 1). The default keeps today's behavior until the owner sets another value.

### 4.6 Seed, documents, tests, front end

- **AC24.** WHEN `pnpm db:seed` is updated THEN it creates data in the new shapes (mock tests with `items`, attempts with `mockTestId`, snapshots). No migration script is written: the databases are reseeded.
- **AC25.** WHEN this ticket is done THEN these documents are updated in the same change: `docs/04-business-logic/01-ai-scoring.md`, `docs/03-architecture/06-data-dictionary.md`, `docs/03-architecture/03-data-persistence.md`, `docs/03-architecture/05-queues-and-realtime.md`, `docs/08-integration-contracts/03-endpoint-index.md`, `docs/08-integration-contracts/02-error-codes.md` (new codes only if the shared ones do not fit), the architecture paragraph of `AGENTS.md`, `docs/layout-and-index.md`, and a note in `architecture-refactor/design.md`. The retry statement of `scoring-pipeline-v2/design.md` section 4 (3 automatic retries per stage) is marked outdated there, and so is the S3 branch "mark FAILED (user cause), refund credit" (lines 53 and 54); that design is rewritten in its own ticket.
- **AC26.** WHEN the tests run THEN they include: the tests of current behavior written first (AC12), the history guard (AC7), each status transition (AC3), a stage retried once and the run stopped at its second failure (AC15), `FAILED` is final and refunded in one transaction, also when a result arrives late (AC17, AC18), double refund is impossible under parallel calls (AC18, AC19), a mock test stopped at the first final failure and a late answer refused (AC19, AC20b), no score shown for a failed attempt (AC20a), the reconciler (AC20) and idempotent submit (AC13).
- **AC27.** _(FE, follows the backend contract; the file list is approved in the design step.)_ WHEN the backend is changed THEN the front end follows for: the route `/mock-test` and the route segment name, the `questionId` and `question` fields, string statuses, the `summary` field, the stage statuses in the progress events, a "try again" action that submits a new answer (practice), and the mock test room leaving cleanly when the test fails.

## 5. Out of scope

- The audio quality gate, the content gate, speech features, evidence-based LLM scoring and per-criterion feedback (tickets after this one).
- The Python service, GOP, Praat, spaCy, ERRANT, forced alignment and any choice between speech recognizers.
- Changes to prompts, rubrics, the pronunciation band rule or the band formula.
- Timeouts, circuit breakers and bulkheads of the providers (they belong to the stage tickets that touch each provider).
- A table for teacher ratings, and the scripts that compare with teachers.
- Splitting the API and worker into separate processes, the Socket.io Redis adapter, scaling.
- Content, tts, file, voice-room and billing changes other than calling their public APIs.
- Which numbers and highlights the front end shows per criterion. The principle for later tickets: show only what a learner understands at a glance and what directly explains the band (counts and plain-language measures, highlights on the transcript, strengths and limitations tied to a place in the answer). Technical measures may be computed as evidence for the judge but are not shown as raw numbers.

## 6. Decisions that change the earlier design

| Earlier design (architecture-refactor)                                      | This spec                                                                                                                                                            |
| :-------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Attempt status keeps numeric values so the FE needs no change (section 4.4) | String constants. The databases are reseeded, so no conversion is needed, and the FE changes anyway                                                                  |
| `questionSnapshot` field on attempts only                                   | `question` snapshot on `Attempt` and on every `MockTest` item                                                                                                        |
| `speakingsessions` collection, model `MockTest`, route unchanged            | Collection, route and code names all become `mock-test` / `MockTest`                                                                                                 |
| Scoring failure refunded after the last retry (section 9)                   | Refund at once when the failure is final (second try of a stage, or a code that is not retried). There is no re-score. There is no user-fault failure after the charge: the audio gate stops those before it, and an answer that passed is scored |
| `attemptanalyses` unchanged                                                 | `AttemptAnalysis` restructured and `AttemptEvidence` added                                                                                                           |

## 7. Decisions of the owner

All eight questions are answered; none remain open.

1. Answers that pass the audio gate but have no words, few words, or are not in English are scored with low bands and the estimated flag, with no refund (AC16a). The S3 branch "mark FAILED, refund" of `scoring-pipeline-v2/design.md` is dropped when that design is rewritten.
2. A failed attempt is refunded at once, in the transaction that marks it `FAILED` (AC18). Revised on 2026-12-17; it replaced the 24 hour rule.
3. There is no re-score. Each stage runs at most twice: a retry of the same stage once, then the attempt fails (AC15). A failed answer stops a mock test at once (AC19). Revised on 2026-12-17; it replaced the single re-score.
4. Provider raw payloads are not stored (AC11). The normalized data in `AttemptAnalysis` and `AttemptEvidence` is kept.
5. Status values are strings (AC3).
6. The leaderboard pools attempts by `questionId` across forecasts (AC8).
7. The route is renamed to `/mock-test` (AC1).
8. `Idempotency-Key` stays in this ticket (AC13).
