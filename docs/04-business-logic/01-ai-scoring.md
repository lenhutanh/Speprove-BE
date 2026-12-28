# AI Scoring Flow

> A learner's spoken answer (one practice question, or each question of a mock test) passes a synchronous S1 audio quality gate (`POST /v1/vad`) before credit deduction, and is then scored by the `assessment` module in **one BullMQ job** that runs four stages in order: **ASR → PRONUNCIATION → FEATURES → JUDGE**. The `practice` module owns attempts, mock tests, credits and refunds, and listens to `assessment` through an interface. Mock tests add one aggregation job that computes the band of the whole test.
>
> Specs: [`specs/practice-assessment/`](../specs/practice-assessment/design.md), [`specs/audio-quality-gate/`](../specs/audio-quality-gate/design.md), [`specs/speech-features/`](../specs/speech-features/design.md), [`specs/gop-pronunciation/`](../specs/gop-pronunciation/design.md), and [`specs/evidence-based-scoring/`](../specs/evidence-based-scoring/design.md).

## 1. Context

1.1. **Practice:** the learner answers one question. Credits are deducted when the attempt is created (`POST /api/v1/attempt`). Practice history lists attempts with `mockTestId: null` only.
1.2. **Mock test:** the learner creates a mock test (`POST /api/v1/mock-test`). The questions are picked from the active forecast by eligibility in the database (offered content only, enough Part 1 questions per topic, enough Part 3 questions per cue card) and stored on the test as snapshots (`items`). Credits for the whole test are deducted once, in the same transaction as the creation. Each answer is an attempt with a `mockTestId` and the `order` of its item.
1.3. **Level test:** a mock test that the learning path starts (`POST /api/v1/learning-path/test`): placement and Mini test have 6 questions (3 of Part 1, a cue card, 2 of Part 3), a milestone test has 14 (9, 1, 4) and must be completed within 24 hours. The room, the scoring and the socket events are those of a mock test. Its answers have the kind `LEVEL_TEST`, and the path reads the result the next time it is opened. An answer that could not be scored is recorded again (3.3), so nothing is refunded. When half of the answers have no words, the test does not count.
1.3. Every attempt stores a **snapshot of its question** (`Attempt.question`), so editing or hiding a question never changes history.
1.4. Prices are `PricingRule` rows in the database, read by `PricingService.quote()` when `WalletService.charge` runs ([payment and credit](./02-payment-and-credit.md)).

## 2. Flow

```mermaid
sequenceDiagram
    participant FE
    participant P as AttemptService (practice)
    participant Q as speaking-queue (BullMQ)
    participant A as AssessmentService (worker)
    participant L as PracticeListener
    participant Ext as Groq / Azure

    FE->>P: POST /attempt (questionId, audioFileId, mockTestId?) + Idempotency-Key
    P->>P: S1 Audio Quality Gate (POST /v1/vad; 400 BUS_004/BUS_005 before charging)
    P->>P: Transaction: check file, snapshot question, deduct credits (practice), create Attempt PENDING (mock: advance the index)
    P->>Q: job scoring:attempt (id attemptId-runs), after the commit
    P-->>FE: attempt (PENDING)
    Q->>A: process
    A->>L: onStageChanged (attempt SCORING)
    A->>Ext: ASR (Groq STT), PRONUNCIATION (Azure or analyzer /v1/pronunciation), FEATURES (analyzer /v1/speech-features + BE), JUDGE (Groq LLM)
    A->>L: onCompleted (summary) or onFailed (stage, code)
    L->>L: Attempt DONE or FAILED
    L-->>FE: socket attempt:updated (practice only)
    L->>L: mock: refreshStatus, then job practice:aggregate-mock-test
```

| Stage           | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Writes to                                                                                                       |
| :-------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------- |
| `ASR`           | Groq STT (`GROQ_STT_MODEL`, default `whisper-large-v3-turbo`) on a fresh download URL. Aggregates `avgLogprob`, `confidence`, and `maxCompressionRatio` (`> 2.4` fails stage `ASR` as `PROVIDER_REJECTED`)                                                                                                                                                                                                                                                              | `AttemptAnalysis.asr`                                                                                           |
| `PRONUNCIATION` | `PronunciationStage` delegates to `IPronunciationAssessmentProvider` selected by `PRONUNCIATION_PROVIDER` (`azure` default per D7, or `gop` via `speprove-analyzer` `POST /v1/pronunciation` with CTC-GOP, `espeak-ng` `en-us`/`en-gb`, and `npviVowel`). `SpeechMapper` builds display/scoring transcripts, words with times, pauses, and pronunciation evidence (`source: 'AZURE' \| 'GOP'`)                                                                          | `AttemptEvidence` (`words`, `pauses`, `pronunciation`), `AttemptAnalysis.asr` texts                             |
| `FEATURES`      | `SpeechFeaturesService`: streams audio on a fresh URL to `speprove-analyzer` `POST /v1/speech-features` (SNR, clipping, Praat gender-independent F0 semitones & intensity; fail-closed on errors or zero speech) and computes BE temporal fluency (syllables/s, `pauseRatePerMin`, `meanPauseDurationSec`, `MLR` on `>= 0.25s`) and `qualityFlags`                                                                                                                      | `AttemptAnalysis.features`, `AttemptAnalysis.versions.features`                                                 |
| `JUDGE`         | `LLMEvaluator` delegates to `IJudgeProvider` selected by `JUDGE_PROVIDER` (`groq` default text-only fallback, or `gemini` audio-native `gemini-3.5-flash-lite` reading bounded audio + `AttemptAnalysis.features` + inline pause markers + CMUdict/function-word pre-filtered neutral pronunciation suspects) → `EvaluatorResponseParser` + BE guardrails (reconciling confirmed word errors and `accuracy`/`fluency`/`prosody` scores while keeping raw GOP immutable) | `AttemptAnalysis.judgements`, reconciled `AttemptEvidence.pronunciation`; the listener writes `Attempt.summary` |

2.1. `StageRunner` (`src/modules/assessment/pipeline/stage-runner.ts`) runs the stages. It skips a stage that is `DONE` or `SKIPPED`, so a queue retry redoes only the failed stage and never calls a finished provider again. Before each stage it asks the listener `isActive(attemptId)`; an attempt that is no longer `PENDING` or `SCORING` (for example because its mock test already failed) stops there and costs no more provider calls.
2.2. Before each provider call of `ASR`, `PRONUNCIATION`, and `FEATURES` (including a retry) the stage asks `IAudioUrlProvider` for a fresh download URL (`FileAudioUrlProvider`, which uses `FileService.getDownloadUrl`). No URL is stored in a job or a document.
2.3. **No words:** when the transcript has no letter or digit, `PRONUNCIATION`, `FEATURES`, and `JUDGE` are `SKIPPED`, every band is 1 (`NO_WORDS_BAND`), `confidence` is 0, `estimated` is true and the attempt ends `DONE`. The credit is kept: the answer was scored.
2.4. **Fluency metrics:** v1 `computeFluencyMetrics` (`src/modules/assessment/features/fluency-metrics.util.ts`) derives display fluency metrics from stored words and pauses on demand (`MIN_PAUSE_SECONDS` 0.25 s per de Jong & Bosker, 2013; `LONG_PAUSE_THRESHOLD` 1.0 s). Stage `FEATURES` persists v2 `AttemptAnalysis.features` (`featureVersion: 'v1'`), including acoustic/prosodic measurements from `speprove-analyzer`, `computeTemporalFluency` (syllable rates, `pauseRatePerMin`, `meanPauseDurationSec`, and `MLR` split on all pauses `>= 0.25 s` per Bosker et al., 2013), ASR quality, and `qualityFlags`. The front end shows a pause from 0.5 seconds (a convention, not calibrated) and in red above 1 second.
2.5. Raw provider payloads are not stored.

**Collections:**

- `Attempt` (`practice`): light data for lists: `status`, `summary` (bands, `confidence`, `estimated`, `scoringVersion`, `transcriptPreview`), `failure`, `refundedAt`, the question snapshot.
- `AttemptAnalysis` (`assessment`, 1-to-1 via `attemptId`): stage records (`name`, `status`, `tries`, `startedAt`, `finishedAt`, `durationMs`, `errorCode`), `asr`, `features`, `judgements`, `versions`.
- `AttemptEvidence` (`assessment`, 1-to-1): words, pauses, pronunciation scores, audio duration.

**Mock test band formula** (`aggregateResult` in `mock-test.util.ts`):

1. For each criterion (fluency, pronunciation, lexical, grammar), average the scores within each Part.
2. Average across the Parts that have data.
3. `overall` = the mean of the 4 criteria, rounded to the nearest 0.5. Each criterion is also rounded to 0.5.
4. The result also holds `byPart`, `confidence` and `estimated` (true when any answer was estimated).

## 3. Statuses

3.1. `Attempt.status` is a string: `PENDING → SCORING → DONE | FAILED`. Each change is a state-conditional update (`AttemptRepository.transition`) with the allowed sources in `ATTEMPT_ALLOWED_FROM`; a change from a state that is not allowed returns `null` and changes nothing.
3.2. `MockTest.status`: `NOT_STARTED → IN_PROGRESS → PROCESSING → COMPLETED | FAILED`, with the allowed sources in `MOCK_TEST_ALLOWED_FROM`.

- Each answer moves `IN_PROGRESS` to `IN_PROGRESS` (the index advances); the first answer of a test of one question, or the last answer, moves it to `PROCESSING`.
- `MockTestService.refreshStatus()` runs after each attempt finishes or fails. It does nothing until every answer is in and none is `PENDING` or `SCORING`. Any `FAILED` attempt makes a mock test `FAILED` with `failures[]` (attempt id, stage, code), and a level test `RETRY`. When all are `DONE` and `scoringQueuedAt` is null, a conditional update sets it and `practice:aggregate-mock-test` is enqueued, so the job is queued once.

3.3. **`RETRY`, level tests only:** `PROCESSING → RETRY → PROCESSING`. In `RETRY`, `GET /mock-test/:id/current-question` gives the first failed question, and an answer sets the same attempt back to `PENDING` with the new recording, in one transaction. This is the only way out of `FAILED` for an attempt. `AssessmentService.restart` clears the old transcript and judgements and raises `runs`; a job of an earlier run is skipped. The test goes back to `PROCESSING` when no failed answer is left.

## 4. Realtime (Socket.io)

| Event               | When                                                                | Payload                                                                    | FE listener                                                 |
| :------------------ | :------------------------------------------------------------------ | :------------------------------------------------------------------------- | :---------------------------------------------------------- |
| `attempt:updated`   | Every stage change and the final status. **Practice attempts only** | `attemptId`, `questionId`, `status`, `stages` (ordered `{ name, status }`) | `features/practice/hooks/use-question-answers.ts`           |
| `mock-test:updated` | The test became `COMPLETED`, `FAILED` or `RETRY`                    | `mockTestId`, `status`                                                     | `features/practice/components/mock-test/mock-test-room.tsx` |

4.1. Events go to the `userId` room. `Notifier` (`src/modules/practice/notifier.service.ts`) is the only user of `SocketService` in `practice`. The constants are `SOCKET_EVENTS` in `src/modules/practice/practice.constants.ts`, and the FE keeps a copy in `src/constants/constants.ts`. The two must stay in sync.
4.2. Three persistent notifications (module `notification`, no email): `MOCK_TEST_COMPLETED` when a test becomes `COMPLETED` (a level test has its own words), `ASSESSMENT_FAILED_REFUNDED` when a refund is paid, and `LEVEL_TEST_FAILED` when a level test became `RETRY`. Their idempotency keys (`mock-test-completed:<id>`, `refund:<refType>:<id>`, `level-test-failed:<id>`) make a repeated job or reconciler run notify once. A failing notification never undoes a status or a refund. A finished practice attempt and a single mock answer create none.

## 5. Failures, retries and refunds

5.1. **Failure catalog** (`SCORING_FAILURE` in `assessment.constants.ts`, `failure = { stage, code, message, at }`): `PROVIDER_TIMEOUT`, `PROVIDER_RATE_LIMITED`, `PROVIDER_UNAVAILABLE`, `PROVIDER_AUTH_OR_QUOTA`, `PROVIDER_REJECTED`, `OUTPUT_INVALID` (JUDGE only), `STAGE_TIMEOUT` (set only by the reconciler, section 5.5), `JOB_LOST` (SUBMIT only), `INTERNAL`. `FAILURE_CODE_STAGES` lists the stages where a code is valid; `classifyFailure` turns any other combination into `INTERNAL`. The stage is one of `ASR`, `PRONUNCIATION`, `FEATURES`, `JUDGE`, `SUBMIT`.
5.2. **Automatic retry:** each stage runs at most `STAGE_MAX_TRIES` (2) times, so a failed stage is retried once. The count is kept in the stage record (`tries`). When a stage fails with `PROVIDER_TIMEOUT`, `PROVIDER_RATE_LIMITED`, `PROVIDER_UNAVAILABLE` or `OUTPUT_INVALID` on its first try, the runner leaves the stage `RUNNING` and throws `StageRetryError`; BullMQ runs the job again after its exponential backoff (2 s, kept by Redis, so no worker slot is held) and the runner redoes only that stage, because `DONE` stages are skipped. A second failure of the same stage, or any other code (auth, quota, rejected input, an open circuit breaker), marks the stage `FAILED`, reports the failure and ends the run. The next stage starts with its own two tries. The job allows `SCORING_JOB_ATTEMPTS` runs (one plus one retry per stage)..
5.2.1. **Provider resilience:** each adapter wraps its own call in a `ResilienceClient` (`core/resilience`) named `groq-stt`, `groq-llm` or `azure-speech` (`ASSESSMENT_RESILIENCE`): a timeout of `AI_TIMEOUT_MS` (`TaskCancelledError`, classified `PROVIDER_TIMEOUT`) and a circuit breaker that opens after five consecutive transient failures (`BrokenCircuitError`, classified `PROVIDER_UNAVAILABLE`). The Groq SDK's own retries are off (`maxRetries: 0`) so that retries happen only in the queue (section 5.2). The runner has no timeout of its own.
5.3. **No re-score.** A failure is final. The learner submits the answer again (practice, charged like any submit) or starts a new mock test. `FAILED` has no way out, except in a level test (3.3): nothing moves an attempt from `FAILED` to `SCORING`, and `DONE` is reached only from `SCORING`, so a late result can never revive a refunded attempt. The job id is `${attemptId}-${runs}` (BullMQ does not accept `:` in a custom id).
5.4. **Failure and refund are one step** (`RefundService`): `failAttempt` (practice) and `failMockTestAttempt` (mock test) run in one transaction a conditional update to `FAILED` (with `failure` and, for practice, `refundedAt`; the condition is the previous status and `refundedAt: null`) and `WalletService.refund`. Both happen or neither, so a refund happens once even when started many times, and an attempt is never `FAILED` without its refund. Socket events and notifications are sent after the commit.

- Practice attempt: the failed attempt is refunded (the amount of its own charge).
- Level test: only the answer is marked `FAILED`, without a refund; the others go on (3.3).
- Mock test: the first answer that fails for good moves the test to `FAILED` from `NOT_STARTED`, `IN_PROGRESS` or `PROCESSING`, records itself in `failures[]`, refunds the whole test once and sets the answers still `PENDING` or `SCORING` to `FAILED` (`SUBMIT`, `INTERNAL`, "stopped because another answer failed") in the same transaction. A second answer failing in the same moment marks only its own attempt. `POST /attempt` refuses an answer for a `FAILED` or `COMPLETED` test with `BAD_REQUEST`; the check is the conditional update inside the submit transaction.
- `GET /attempt/:id` returns the transcript, evaluation, fluency metrics, pronunciation scores and word assessments only when the attempt is `DONE`.
  5.5. **Reconciler** (`ReconcileService`, job `practice:reconcile` on `practice-queue`, every `RECONCILE_INTERVAL_MS`), each run in this order with a page size of `RECONCILE_PAGE_SIZE`:

1. `PENDING` for longer than `RECONCILE_PENDING_AFTER_MS`: submit again and count it in `reconcileTries`; after `RECONCILE_MAX_TRIES` fail it as `JOB_LOST` (through the same two functions, so it is refunded).
2. `SCORING` for longer than `RECONCILE_SCORING_AFTER_MS`: fail it as `STAGE_TIMEOUT` at the stage that was running, through the same two functions (refunded).
   5.6. **Idempotent submit:** the `Idempotency-Key` header (at most `IDEMPOTENCY_KEY_MAX` characters) is stored with the attempt under a unique partial index `{ userId, idempotencyKey }`. A repeated key returns the first attempt, charges nothing and queues nothing. An error while queuing after the commit is logged and the attempt stays `PENDING` for the reconciler.

## 6. Related code

- `src/modules/practice/attempt/attempt.service.ts`: submit, history, leaderboard, detail.
- `src/modules/practice/mock-test/mock-test.service.ts`: creation (selection and charge), current question, `refreshStatus`, `aggregate`.
- `src/modules/practice/practice-listener.service.ts`: implements `AssessmentListener`.
- `src/modules/practice/refund.service.ts`, `reconcile.service.ts`, `notifier.service.ts`.
- `src/modules/practice/jobs/practice.producer.ts`, `practice.consumer.ts`.
- `src/modules/assessment/assessment.service.ts`: `submit`, `process`, `getResult`, `setListener`.
- `src/modules/assessment/audio-quality-gate.service.ts`: S1 audio quality gate (`POST /v1/vad`).
- `src/modules/assessment/features/`: `speech-features.service.ts`, `fluency-metrics.util.ts`, `syllable-counter.util.ts`, `speech-features.constants.ts`, `speech-features.type.ts`.
- `src/modules/assessment/pipeline/`: `stage-runner.ts`, `classify-failure.util.ts`, `stages/` (`asr`, `pronunciation`, `features`, `judge`).
- `src/modules/assessment/jobs/scoring.producer.ts`, `scoring.consumer.ts`.
- `src/modules/assessment/adapters/{audio-analysis,stt,speech-assessment,evaluator,llm,audio-url}`.

## 7. See also

- [Payment & credits](./02-payment-and-credit.md)
- [Queues and realtime](../03-architecture/05-queues-and-realtime.md)
- [Architecture overview](../01-introduction/01-system-overview.md)
