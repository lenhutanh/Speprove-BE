# Practice and Assessment: Design

> Status: approved by the owner (section 7, six items, plus the eligibility selectors of section 2.6). Requirements: [requirements.md](./requirements.md) (AC numbers refer to it). Ticket: backlog row 14, branch `refactor/practice-assessment`.
> Every statement about the current code comes from reading it on 2026-12-17; nothing was run. Items marked **Decision** are choices among alternatives and need the owner's approval; items marked **Verify** are facts the tasks must check before relying on them.

## 1. Overview

The ticket changes structure and lifecycle and leaves the scoring itself alone (AC12). Five moves:

1. **One `Attempt`, one `MockTest`, strings for statuses, a question snapshot** (AC1 to AC8).
2. **`assessment` becomes a standalone module** with `submit`, `getResult` and a listener it defines (AC9 to AC11).
3. **One scoring job per attempt** that runs ordered stages, records each stage, and can resume (AC10, AC15 to AC17).
4. **Failure, immediate refund, early stop of a mock test and a reconciler** (AC13 to AC20b).
5. **A `Notifier`, configurable worker limits, seed, docs and tests** (AC22 to AC26), then the front end (AC27).

### 1.1 Decision: one job per attempt instead of the three-job chain

Today `transcribe` enqueues `assess`, which enqueues `evaluate`; each job has `attempts: 3` with a 5 s exponential backoff, and the attempt is marked `FAILED` only when the last BullMQ try fails (`speaking-analysis.service.ts`).

|                                              | Three chained jobs (today)                                                                           | One job running stages (chosen)                                                 |
| :------------------------------------------- | :--------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| Retry once, only for transient errors (AC15) | Needs the BullMQ `attempts` to be 1 and a retry written in each handler anyway                       | One `StageRunner` loop reads the failure code and decides                       |
| Resume from the failed stage (AC17)          | Needs a switch on the failed stage that rebuilds each job's payload (`retryAttempt` does this today) | The job reads `stages` and skips those with `DONE`                              |
| Parallel stages later (pipeline v2)          | Natural                                                                                              | The stage list becomes a small graph; the runner is the only place that changes |
| Crash in the middle                          | BullMQ stalled-job recovery re-runs the current job                                                  | Same; finished stages are skipped, the running stage runs again                 |

The alternative costs more now and does not remove any code that the ticket needs. The price of the chosen way is that the v2 tickets change `StageRunner` to run independent stages together; that is one class.

## 2. Backend changes

### 2.1 Module layout

```
src/modules/
  practice/
    attempt/        attempt.model, repository, service, controller, route, validation, dto, mapper, constants, util
    mock-test/      mock-test.model, repository, service, controller, route, validation, dto, mapper, constants, util
    jobs/           aggregate (mock test), reconcile
    practice-listener.service.ts     implements AssessmentListener
    notifier.service.ts              the only user of SocketService in practice
    public.ts
  assessment/
    public.ts                        AssessmentService, AssessmentListener, DTO types, SCORING_FAILURE, STAGE
    assessment.service.ts            submit, getResult
    pipeline/                        stage-runner, stages (asr, azure, judge), classify-failure.util
    analysis/                        attempt-analysis.model, attempt-evidence.model, repositories, mapper
    jobs/                            scoring.producer, scoring.consumer
    adapters/                        unchanged
```

`assessment` imports from `core`, `config` and its own folders only. The `practice` side imports `assessment/public.ts` only. `dependency-cruiser` already has the `cross-module-import` and `no-circular` rules; `pnpm deps` is part of the checks (AC9). The attempt model stops re-exporting analysis types from `assessment`.

### 2.2 Names (AC1)

| Before                                                                                                         | After                                                                                                       |
| :------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `practice/mock-test/speaking-session.*`                                                                        | `practice/mock-test/mock-test.*`                                                                            |
| `SpeakingSession`, `SpeakingSessionService`, `ISpeakingSessionRepository`, `TOKENS.ISpeakingSessionRepository` | `MockTest`, `MockTestService`, `IMockTestRepository`, `TOKENS.IMockTestRepository`                          |
| collection `speakingsessions`                                                                                  | `mocktests`                                                                                                 |
| route `/api/v1/speaking-session`                                                                               | `/api/v1/mock-test` (`main/routes.ts`)                                                                      |
| `SESSION_STATUS`, `SPEAKING_SESSION_TYPE`, `SPEAKING_SESSION_MODE`, `MAX_RETRY`                                | `MOCK_TEST_STATUS`, `MOCK_TEST_TYPE`; `SPEAKING_SESSION_MODE` is deleted; `MAX_RETRY` becomes configuration |
| jobs `speaking:transcribe`, `speaking:assess`, `speaking:evaluate`, `speaking:score-session`                   | `scoring:attempt`, `practice:aggregate-mock-test`, `practice:reconcile`                                     |
| `SpeakingProducer`, `SpeakingConsumer`, `SpeakingAnalysisService`                                              | `ScoringProducer`, `ScoringConsumer` (in `assessment`), `AssessmentService`                                 |
| queue name `speaking-queue`                                                                                    | unchanged (a queue name is infrastructure, not a model name)                                                |

### 2.3 `Attempt` (AC2 to AC4, AC7, AC8, AC13, AC16, AC18)

```
Attempt {
  userId, mockTestId (null for practice), questionId, order, part, audioFileId, duration
  question: { content, part, topicId?, topicName?, category?, bulletPoints[], parentId?, parentContent? }
  status: PENDING | SCORING | DONE | FAILED
  summary: { overall, fluency, pronunciation, lexical, grammar, confidence, estimated, scoringVersion, transcriptPreview }
  failure: { stage, code, message, at }
  refundedAt, reconcileTries, isPublic, idempotencyKey
}
```

- `mode`, `analysisProfile`, `analysisVersion`, `analysisMeta` are removed. `analysisMeta.warnings` moves to `AttemptAnalysis.judgements[].warnings`; `currentStage` moves to the stage records.
- `refundedAt` and `isPublic` are used by practice attempts only. For an attempt of a mock test the refund state is on the `MockTest` (AC19).
- `question` is copied once at creation by the call in section 2.6. `part` stays a top-level field because it is indexed and aggregated.
- `reconcileTries` counts how many times the reconciler re-queued the attempt (AC14, AC20).
- Field bounds: each string and array in `question` has the same `min`/`max` in the model and the Zod schema, taken from one `*_LIMITS` constant (owner's rule). **Verify** whether `question.constants.ts` already exports limits for content and bullet points, and reuse them.
- Indexes (AC8), each checked with `explain` in an integration test:

| Index                                                                                                                           | Serves                                     |
| :------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------- |
| `{ userId, questionId, mockTestId, createdAt: -1 }`                                                                             | `listPracticeHistory` (`mockTestId: null`) |
| `{ questionId, status, isPublic, summary.overall: -1 }`                                                                         | leaderboard                                |
| unique partial `{ mockTestId, order }`, unique partial `{ mockTestId, questionId }` (partial on `mockTestId` being an ObjectId) | one answer per question in a test          |
| `{ status, updatedAt }`                                                                                                         | reconciler                                 |
| unique partial `{ userId, idempotencyKey }` (partial on `idempotencyKey` being a string)                                        | idempotent submit                          |

The current indexes `{ userId, createdAt, _id }` and `{ userId, forecastQuestionId, createdAt }` are removed with the field rename. `getList` (`GET /attempt`) is replaced by `listPracticeHistory` with the filter `questionId` (AC7): the only caller in the front end is `practice-history.tsx`.

### 2.4 `MockTest` (AC3, AC5, AC6, AC19, AC21)

```
MockTest {
  userId, forecastId, voiceId, type
  items: [{ order, part, questionId, question: { same shape as Attempt.question } }]
  status: NOT_STARTED | IN_PROGRESS | PROCESSING | COMPLETED | FAILED
  currentQuestionIndex, startedAt, finishedAt, scoringQueuedAt
  result: { overall, fluency, pronunciation, lexical, grammar, confidence, estimated, byPart[] }
  refundedAt, failures[]   // failures: { attemptId, stage, code }
}
```

- `items` replaces `questions { part1[{forecastTopicId, forecastQuestionIds}], part2, part3 }`. The topic of a Part 1 question is `item.question.topicId`; the "new topic" transition audio compares it with the previous item.
- `forecastId` is used only to pick questions (AC5).
- `getSessionTotalQuestions` becomes `items.length`; `MAX_QUESTIONS_PER_SESSION` stays as a limit for the `items` array.
- `result.byPart[]` holds the per-Part means so the result screen can show them (AC21). `confidence` and `estimated` are the lowest confidence and the OR of the flags of the answers.
- `failures[]` is written when the test becomes `FAILED`, so the learner and the maintainer see which answer failed at which stage with which code.

### 2.5 Status and transitions (AC3)

`practice/attempt/attempt.constants.ts` and `practice/mock-test/mock-test.constants.ts` hold the string constants (`as const` with a derived type, UPPER_SNAKE values). A table in each file lists the allowed transitions; one function per model changes status with a state-conditional update (`updateOne({ _id, status: { $in: from } }, ...)`) and returns `null` when the transition is not allowed, so a repeated or late event is ignored instead of overwriting. The allowed transitions:

| Attempt                                     | From                 | To        |
| :------------------------------------------ | :------------------- | :-------- |
| submit                                      | (new)                | `PENDING` |
| a worker takes the job                      | `PENDING`            | `SCORING` |
| all stages done                             | `SCORING`            | `DONE`    |
| a stage failed for good, reconciler timeout | `SCORING`, `PENDING` | `FAILED` (with `refundedAt`, one transaction, AC18) |

`FAILED` and `DONE` have no way out. Nothing moves an attempt to `SCORING` from `FAILED`, so a late result cannot revive a refunded attempt.

| MockTest                                 | From          | To            |
| :--------------------------------------- | :------------ | :------------ |
| first answer                             | `NOT_STARTED` | `IN_PROGRESS` |
| next answer (index advances)             | `IN_PROGRESS` | `IN_PROGRESS` |
| last answer submitted                    | `IN_PROGRESS` or `NOT_STARTED` (one-item test) | `PROCESSING`  |
| all answers `DONE`, aggregation finished | `PROCESSING`  | `COMPLETED`   |
| an answer failed for good                | `NOT_STARTED`, `IN_PROGRESS` or `PROCESSING` | `FAILED` (with `refundedAt`, one transaction, AC19) |

`FAILED` has no way out. A `FAILED` or `COMPLETED` test accepts no answer: `advanceMockTest` is a conditional update on the status, inside the submit transaction (AC20b), so the check and the charge cannot be separated.

### 2.6 Question snapshot (AC4)

`content/public.ts` exports `QuestionService`, whose only method that reads one question for outsiders is `getSummary(id)` (it throws 404 for a question that is not offered, which is the visibility check). The snapshot needs many questions in one round trip, so the ticket adds to `QuestionService`:

```
getSummaries(ids: string[]): Promise<QuestionSummaryDto[]>
```

with one `find({ _id: { $in } })`, one populate of topic and parent, the same `isOfferedQuestion` filter, and the result in the order of `ids`. `QuestionSummaryDto` gains `topicId` and `parentId`. A missing or hidden id makes the call throw `NOT_FOUND`, so a test cannot start with a hidden question.

- **Practice:** `AttemptService.submit` calls `getSummaries([questionId])`.
- **Mock test:** `MockTestService.create` picks questions, then makes one call for all of them (up to 14: 9 + 1 + 4) and builds `items`.
- **Picking stays in `content`**: `ForecastTopicService.getRandomTopics`, `ForecastQuestionService.getRandomPart1Questions/getRandomPart2Question/getRandomPart3Questions`. They return forecast links, so the call reads `questionId` from each result. Their exclusion lists today are link ids (`_id: { $nin }` in `forecast-topic.repository.ts` and `forecast-question.repository.ts`), while `items` now hold bank ids (`question.topicId`, `questionId`). **Decision:** change the two exclusion filters to match `topicId` and `questionId` of the link instead of `_id`. This is a small change in `content`, and it is also more correct, because a new active forecast has new links but the same bank questions. If the owner prefers not to touch `content` selectors, the alternative is to look the links up again, which costs two more queries and keeps the link ids alive in `practice`; I do not recommend it.
- **Eligibility is computed in the database (AC5a).** Today the three selectors sample first and never check that enough questions exist, so a test can be built short and Part 2 can fail with `NOT_FOUND` once the recent cue cards are excluded. The selectors change as follows, each as one aggregation: Part 1, group the offered questions by topic link, keep topics whose count is at least `part1PerTopic`, exclude recent topics, `$sample` `part1Topics` of them, then `$sample` `part1PerTopic` offered questions of each chosen topic (the existing `$sort` by `order` stays); Part 2, keep cue cards whose count of offered Part 3 questions is at least `part3`, exclude recent cue cards, `$sample` one; Part 3, `$sample` `part3` offered questions of that cue card. "Offered" means the question and its topic or parent are not hidden (`isOfferedQuestion` rules in `question.util.ts`, written as `$lookup` conditions). The service throws `BUSINESS_RULE_VIOLATION` when a selector returns fewer documents than requested, and that happens before `walletService.charge`, which already runs after the selection. The counts come from `MOCK_TEST_QUESTIONS` and are not changed. **Verify** the exact hidden rules for a topic link and a cue card in `isOfferedQuestion` and in `forecast-topic.service.findInactiveLinkIds` before writing the `$lookup` conditions, and check the plans with `explain` in an integration test (AC8 style).
- **Reordering questions is out of this ticket.** `order` is set once at import (`lastOrder + 1`, `forecast-question.service.ts`), there is no endpoint that changes it, and the front end has `@dnd-kit` installed but unused. The mock test copies the items it picked, so a later reorder does not affect it. The need is recorded in `technical-debt.md`.
- These internal imports of `content` services (`ForecastService`, `ForecastTopicService`, `ForecastQuestionService`, `VoiceService`) and of `FileService` already exist in `practice`. The ticket does not widen them and does not fix them; it only removes the uses of `ForecastQuestionService.getDetails` (replaced by the snapshot). They are listed in `docs/plan/technical-debt.md` in the same change as a remaining item.
- Audio for the current mock question: `getCurrentQuestion` reads `item.question.content` from the stored item and asks `VoiceService.getAudios` as today; it no longer calls `getDetails`.

### 2.7 The `assessment` module (AC9 to AC12)

```ts
interface AssessmentListener {
  onStageChanged(e: { attemptId: string; stages: StageView[] }): Promise<void>
  onCompleted(e: { attemptId: string; result: AttemptResultSummary }): Promise<void>
  onFailed(e: { attemptId: string; failure: ScoringFailure }): Promise<void>
}

class AssessmentService {
  submit(input: { attemptId; audioFileId; questionContent; part }, listener): Promise<void>
  getResult(attemptId): Promise<AssessmentResultDto | null>
}
```

- `submit` is idempotent and is also the resume call. It enqueues `scoring:attempt` with the job id `${attemptId}-${runs}` (BullMQ rejects `:` in a custom job id), where `runs` is read from `AttemptAnalysis.runs` (0 at the first submit; `submit` increments it when the previous run ended in `FAILED`, which no longer happens through the API, so `runs` stays 0 in practice). A second `submit` while that job exists is a no-op (BullMQ ignores a duplicate job id), which is what the reconciler relies on. **Verify** that BullMQ keeps a failed or completed job long enough for the duplicate check, or the reconciler could re-run a finished attempt: the `PENDING` status check on the practice side is the second guard, because a worker moves the attempt to `SCORING` before its first stage.
- **Audio URL (AC14a).** The input carries `audioFileId`, not a URL. `assessment` defines a port `AudioUrlProvider { getUrl(audioFileId): Promise<string> }`, and its adapter calls `FileService.getDownloadUrl` from `file/public.ts`. The `ASR` and `AZURE` stages call the port right before each provider call (including a retry), because a private file's presigned URL lives `STORAGE_PRESIGN_GET_TTL_SEC` (default 900 s). Tests use a fake port. `file/public.ts` already exports `FileService`, so `file` needs no change.
- The listener is registered once at start-up (`practice` calls `assessment.setListener(...)` in its DI file). This keeps the dependency pointing from `practice` to `assessment` (AC9). The job data carries no listener; the consumer uses the registered one.
- `getResult` returns `AssessmentResultDto`: transcript, the evaluation shape the front end reads today, the derived `fluencyMetrics` (section 2.8), `pronunciationScores` and `wordAssessments`. `AttemptMapper` in `practice` only composes the attempt fields with this DTO.
- `assessment` no longer touches the `Attempt` collection, `ISpeakingSessionRepository`, `WalletService` or `SocketService`. The 12 constructor parameters of `SpeakingAnalysisService` drop to the stage classes, the analysis repositories, the evidence repository and the config.

### 2.8 `AttemptAnalysis` and `AttemptEvidence` (AC11)

```
AttemptAnalysis {                       // one per attempt, small, read on every detail request
  attemptId (unique), runs
  versions: { pipeline, asr: {provider, model}, pronunciation: {provider, model, config}, judge: {provider, model, promptVersion} }
  stages: [{ name, status, startedAt, finishedAt, durationMs, tries, errorCode }]
  asr: { rawText, cleanText, scoringText, provider, model, confidence, durationSec }
  features: {}                          // typed container, filled by later tickets
  judgements: [{ source: 'LLM', overall, confidence, alignmentConfidence, warnings[],
                 fluency|pronunciation|lexical|grammar: { band, strengths[], limitations[], issues[] } }]
}

AttemptEvidence {                       // one per attempt, heavy, read by word-level views and later features
  attemptId (unique)
  words: [{ index, text, startTime, endTime, punctuationAfter }]
  pronunciation: [{ source: 'AZURE', scores: { pron, accuracy, fluency, completeness, prosody },
                    prosodyFeedback,
                    words: [{ wordIndex, score, errorType, expectedIpa, spokenIpa,
                              phonemes: [{ symbol, expectedIpa, spokenIpa, score, startTime, endTime }] }] }]
  pauses: [{ startTime, endTime, duration, afterWordIndex }]
  audioDurationSec
}
```

Rules that follow from the requirements:

- **Azure's scores stay inside `pronunciation[].scores`** and are not copied into `features`; the same section of `judgements` is where a future Azure-based judgement would go. `features` stays empty.
- **No provider raw payload and no `transcription.metadata`** are written (AC11, owner decision 4). The four old transcripts become `asr.rawText` (Whisper), `asr.cleanText` (display), `asr.scoringText` (what the judge reads); `azureTranscript` and `normalizedReferenceText` are not kept because they can be rebuilt from the words and the Whisper text. The Whisper `segments` are dropped: nothing reads them. **Verify** this by searching for `segments` readers before deleting them.
- **Derived numbers are not stored.** `fluencyMetrics` (speech rate, articulation rate, pause counts, pause ratio, mean length of run) is produced today by `SpeechMapper.toSpeechAnalysis` and saved as a Mixed object. After the ticket it is computed from `words`, `pauses` and `audioDurationSec` by a pure function in `assessment/analysis/` whenever the judge stage or `getResult` needs it. That keeps one source of truth, keeps `features` empty, and makes the judge input reproducible. `audioDurationSec` comes from the Azure result (the total of the recognized audio), so it is stored in the evidence; `speechDuration` is computed by the provider from the first and last word, so it is derived from `words`. The mapper also computes `lowScoreWords`, `phonemeErrors`, `breakIssues` and `transcriptMismatch`, and the Azure N-best phonemes, syllables and per-word break and prosody feedback; code reading on 2026-12-17 found no reader of them in the back end or the front end (the prompt uses six numbers of `fluencyMetrics`, `RuleBasedScorer` uses only the Azure scores, the parser uses only the word list for aligning issues), so they are not stored. `spokenIpa` of each phoneme stays, which is enough to say which sound replaced which. **Verify** with a search for each dropped field before deleting it (task 22).
- **Time unit:** `startTime`/`endTime`/`duration` are seconds. The mapper already uses the Azure word `offset` and `duration` as seconds (`startTime: w.offset`), and the provider already divides Azure ticks by `AZURE_TICKS_PER_SECOND` (read 2026-12-17). No new converter is planned; a test pins it.
- **Pauses are not filtered by length** in storage (owner decision). The existing `LONG_PAUSE_THRESHOLD = 1.0` and the front end's 0.5 s filter stay where they are, as presentation and prompt rules, until the feature tickets give them a source.

Risk and test for AC12: the characterization tests record, for a stored Azure result and a stored Whisper result, the six numbers of `fluencyMetrics`, `pronunciationCandidates.scores`, the exact prompt text, the pronunciation band and the parsed evaluation; after the move the same values must come out of the new stored shapes. If something cannot be reproduced exactly, the design falls back to storing the judge input as one extra Mixed field `judgeInput` on the analysis and the owner decides; this fallback is not the plan.

### 2.9 Stages, runner and failure (AC10, AC15, AC16, AC16a)

```
stages = [ ASR, AZURE, JUDGE ]          // names from one STAGE constant in assessment
```

Each stage is a class with `name`, `shouldSkip(ctx)`, `run(ctx)`; the context holds the analysis, the evidence and the input. `StageRunner.run(ctx)`:

1. For each stage in order: if its record is `DONE` or `SKIPPED`, continue (resume, AC17). Otherwise set `RUNNING`, `startedAt`, `tries + 1`, and call the listener's `onStageChanged`.
2. Run the stage. On success store its output (`asr`, evidence, or `judgements`), set `DONE`, `finishedAt`, `durationMs`.
3. On error call `classifyFailure(error, stage)` (`pipeline/classify-failure.util.ts`), which returns a `SCORING_FAILURE` code. If the code is marked retryable and the stage has run fewer than `STAGE_MAX_TRIES` (2) times, leave the stage `RUNNING` and throw `StageRetryError`, so the queue retries the job with its backoff (see the deviations). Otherwise set `FAILED` with the code and call `onFailed`.
4. `OUTPUT_INVALID` comes from the judge's own validation (`isValid === false`), and it is the one retry of that stage.
5. After the last stage, build `AttemptResultSummary` and call `onCompleted`.

`classifyFailure` maps by error type and status, in this order: a timeout error or an `AbortError` to `PROVIDER_TIMEOUT`; HTTP 429 to `PROVIDER_RATE_LIMITED`; HTTP 401, 403 or a quota message to `PROVIDER_AUTH_OR_QUOTA`; other 4xx to `PROVIDER_REJECTED`; 5xx and network errors to `PROVIDER_UNAVAILABLE`; a cockatiel timeout (`TaskCancelledError`) to `PROVIDER_TIMEOUT` and an open breaker (`BrokenCircuitError`) to `PROVIDER_UNAVAILABLE`; `EvaluatorValidationError` to `OUTPUT_INVALID`; anything else to `INTERNAL`. **Verify** which error shapes the Groq SDK, `fetch` calls in `groq-stt.provider.ts` and the Azure SDK raise, and write the table-driven test from real shapes. The table in requirements 4.3.1 lists which stages may record which codes; a test fails on any other pair (stage assigned by the runner, not by the stage).

The runner has no timeout of its own: each provider adapter wraps its call in a `ResilienceClient` (see the deviations). Only the reconciler records `STAGE_TIMEOUT`.

**AC16a, no words.** After `ASR`, if `asr.cleanText` has no words, `AZURE` and `JUDGE` are set to `SKIPPED`, the summary is built with every band 1, `estimated: true`, `confidence` the lowest value the existing scale allows (**Verify** the current floor in `rule-based-scorer.service.ts`), `scoringVersion` as usual, and the attempt ends `DONE`. Few words or another language go through the normal stages.

The retry is the queue's: `ScoringProducer` allows `SCORING_JOB_ATTEMPTS` runs and uses the `BaseProducer` backoff.

### 2.10 Submit, idempotency and charge (AC13, AC14)

```
POST /attempt            body { questionId, audioFileId, mockTestId? }   header Idempotency-Key (optional)
```

`mode` leaves the body: `mockTestId` present means a mock test answer, absent means practice. The Zod schema drops the `refine` on `mode`.

Practice submit, in order:

1. Check the audio file with `FileService.getAudioForOwner(audioFileId, userId)` (ownership and `READY` status); the returned URL is not stored.
2. `getSummaries([questionId])` (visibility check and snapshot).
3. In one transaction: create the `Attempt` (`PENDING`, with `idempotencyKey`) and `walletService.charge({ refId: attempt.id })`.
4. After the commit, `assessment.submit(...)`. An error here is logged and swallowed; the attempt stays `PENDING`.
5. A duplicate key on `{ userId, idempotencyKey }` aborts the transaction (so nothing is charged), the existing attempt is loaded and returned with HTTP 200. The old `CONFLICT` for `{ mockTestId, questionId }` stays for a mock test.

Mock test answer: as today, the charge happened when the test was created (`MockTestService.create`, in one transaction with the document), so the answer submit only creates the attempt, moves `currentQuestionIndex` and the test status, then calls `assessment.submit`. The order of the item is taken from `currentQuestionIndex`, as today; **Verify** a client that sends the same answer twice gets the unique index conflict and not a second advance of the index (the index update is inside the same transaction).

The `delay(() => SpeakingSessionService)` hack in `attempt.service.ts` goes away: `AttemptService` depends on `MockTestRepository` through the interface for the order and status updates, and `MockTestService` depends on `AttemptService`, in one direction only.

### 2.11 Result, failure and refund (AC17 to AC20b)

`PracticeListener` (implements `AssessmentListener`):

| Event            | Practice attempt                                               | Attempt of a mock test                                                                  |
| :--------------- | :------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| `onStageChanged` | `Notifier.attempt(...)` with the stage list                    | store nothing; `Notifier.mockTest(...)` is not sent for a stage                          |
| `onCompleted`    | set `DONE`, `summary`, `duration` (from `SCORING` only); notify | the same, then `MockTestService.refreshStatus(mockTestId)`                               |
| `onFailed`       | `RefundService.failAttempt` (below); notify after commit       | `MockTestService.failMockTest` (below) with the failed attempt; notify after commit      |

`refreshStatus` keeps only the success path: not all answers in yet, nothing; all `DONE` and `scoringQueuedAt` still null, set it with a conditional update and enqueue `practice:aggregate-mock-test`. It no longer decides failure. The aggregation job keeps the existing formula (AC21) and fills `byPart`, `confidence` and `estimated`.

One function per owner makes the failure and the refund a single step (`RefundService` in `practice`, used by the listener and the reconciler):

```
failAttempt(attemptId, failure):
  transaction {
    updateOne({ _id, status in [PENDING, SCORING], refundedAt: null, mockTestId: null },
              { status: FAILED, failure, refundedAt: now })  matched ? walletService.refund({ refId: attempt.id, ...note })
  }
  after commit: Notifier, NotificationService (never inside the transaction)

failMockTest(testId, failure):
  transaction {
    updateOne({ _id, status in [NOT_STARTED, IN_PROGRESS, PROCESSING], refundedAt: null },
              { status: FAILED, refundedAt: now, $push failures })  matched ? walletService.refund({ refId: test.id, ...note })
  }
  the attempt that failed is set FAILED (no refund fields) in the same transaction; the same after-commit rule
```

The condition on the document is the lock: when two answers of a test fail in the same moment, or a result arrives as the test fails, exactly one update matches and the other does nothing. The ledger entry is unique per `refId` as a second guard, and the transaction helper of Mongoose retries a transient write conflict, so a burst of failures (a provider down) neither double refunds nor loses a refund. Each refund touches only the documents of one learner and one wallet, so many refunds do not wait for each other. The test starts two failures and two refunds in parallel against a real in-memory database (AC26).

Late results: `onCompleted` sets `DONE` only from `SCORING`, and an attempt of a failed test is left as it is by the conditional updates, so no score appears next to a refund. When the test is already `FAILED`, the answers still in the queue are skipped by the listener (the check is the same conditional update).

`POST /attempt/:id/rescore`, `POST /mock-test/:id/rescore`, `rescoreCount`, `ATTEMPT_RESCORE_LIMIT` and `MOCK_TEST_RESCORE_LIMIT` are deleted. In `POST /attempt`, a mock test answer goes through `advanceMockTest`, which now answers `BAD_REQUEST` with a clear message when the test is `FAILED` or `COMPLETED` instead of the generic "already submitted" `CONFLICT` (AC20b).

`GET /attempt/:id` (`toDetailResponse`) returns `transcript`, `evaluation`, `fluencyMetrics`, `pronunciationScores` and `wordAssessments` only when the attempt is `DONE`; otherwise it returns the base fields, `stages` and `failure` (AC20a). `GET /mock-test/:id` follows the same rule for the attempts it embeds.

It runs in three places and in no other: the listener's `onFailed`, the reconciler for `JOB_LOST` (AC14) and the reconciler for a stuck `SCORING` attempt (AC20). All three call the same two functions.

### 2.12 Reconciler (AC14, AC20)

A repeatable job `practice:reconcile` on the new `practice-queue` (BullMQ allows one worker per queue name, and the speaking queue now carries only `scoring:attempt`), scheduled like `PaymentReconcileProducer` (`upsertJobScheduler`, `attempts: 1`), started in `main/workers.ts`. Each run, using the `{ status, updatedAt }` index, in this order and with a page size from configuration:

| Rule          | Condition                                                                                                                                            | Action                                                                                                                                                                                                                 |
| :------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lost job      | `PENDING`, `updatedAt` older than `RECONCILE_PENDING_AFTER_MS` (default 5 min)                                                                       | `reconcileTries + 1`, call `assessment.submit` again; when `reconcileTries` reaches `RECONCILE_MAX_TRIES` (default 3), set `FAILED` (`SUBMIT`, `JOB_LOST`) and refund (practice) or fail the test and refund it (mock) |
| Stuck         | `SCORING`, `updatedAt` older than `RECONCILE_SCORING_AFTER_MS` (default 15 min)                                                                      | `failAttempt` or `failMockTest` with the current stage and `STAGE_TIMEOUT`, which refunds in the same transaction                                                                                                     |

The default numbers 5 min and 15 min come from `architecture-refactor` section 9; both are environment variables read through the config object, none is a literal in the code. The first run after a restart handles everything that was stuck while the server was down.

### 2.13 `Notifier` and the worker (AC22, AC23)

`practice/notifier.service.ts` is the only place in `practice` that uses `SocketService`. Events keep their names:

```
attempt:updated    { attemptId, questionId, mockTestId, status, stages: [{ name, status }] }
mock-test:updated  { mockTestId, status }
```

The stage list is sent in order, so the front end draws the steps from it (AC10). Today the three-stage events are sent only for practice attempts; that stays: a mock test attempt does not send `attempt:updated`, only the test-level event.

Persistent notifications (AC22a) are separate from these live events. `Notifier` gets two more methods that call `NotificationService.notifyUser` from `notification/public.ts`: `mockTestCompleted(test)` (kind `MOCK_TEST_COMPLETED`, `refType` `mock_test`, key `mock-test-completed:${id}`) and `refunded(refType, id, userId)` (kind `ASSESSMENT_FAILED_REFUNDED`, key `refund:${refType}:${id}`). They are called by the aggregation job after it sets `COMPLETED`, and by `RefundService` after the refund transaction commits; `notifyUser` already swallows errors and honors the idempotency key. Title and body come from the existing template builder in `notification/templates/`; **Verify** it before writing the two templates. The existing `NOTIFICATION_KIND` values need no change. No email is sent: the only mail template today is the OTP.

`ScoringConsumer` starts with `concurrency` and `limiter` from `SCORING_CONCURRENCY` (default 1) and `SCORING_RATE_MAX`/`SCORING_RATE_DURATION_MS` (default unset, no limiter). `BaseConsumer.start(options)` already merges options over its default `concurrency: 1`, so `core/queue` does not change.

### 2.14 Endpoints (AC1, AC7, AC17, AC19)

| Method and path               | Change                                                                                                                         |
| :---------------------------- | :----------------------------------------------------------------------------------------------------------------------------- |
| `POST /attempt`               | body `{ questionId, audioFileId, mockTestId? }`; header `Idempotency-Key`; returns the attempt                                 |
| `GET /attempt`                | filter `questionId`; practice history only (`listPracticeHistory`)                                                             |
| `GET /attempt/leaderboard`    | query `questionId`, `band`; 404 when the question is not offered (one `getSummary`)                                            |
| `GET /attempt/:id`            | detail; fields renamed; `question` read from the snapshot                                                                      |
| `PUT /attempt/:id/share`      | unchanged                                                                                                                      |
| `GET /attempt/:id/word-audio` | unchanged                                                                                                                      |
| `POST /attempt/:id/retry`     | deleted; there is no re-score (Revision 1)                                                                                      |
| `/mock-test`                  | `POST /`, `GET /`, `GET /active-session`, `GET /:id/current-question`, `GET /:id` (`/:id/retry` deleted) |

`docs/08-integration-contracts/03-endpoint-index.md` and `02-error-codes.md` are updated (AC25). A refused answer to a failed or completed mock test uses the shared `BAD_REQUEST` (owner's rule: new codes only where none fits).

### 2.15 Configuration

New environment variables, all with defaults and validated in `src/config/env.config.ts` (Zod): `SCORING_CONCURRENCY`, `SCORING_RATE_MAX`, `SCORING_RATE_DURATION_MS`, `RECONCILE_INTERVAL_MS`, `RECONCILE_PENDING_AFTER_MS`, `RECONCILE_SCORING_AFTER_MS`, `RECONCILE_MAX_TRIES`, `RECONCILE_PAGE_SIZE`. `.env.example` and `docs/09-operations/01-configuration-reference.md` list them. I do not read any `.env` file.

### 2.16 Seed (AC24)

`src/scripts/seed.ts` (read-only for this design; **it is not run**) is rewritten to create mock tests with `items` and snapshots, attempts with `mockTestId`, `question`, `summary`, string statuses, and analysis and evidence in the new shapes. No migration script. The owner reseeds.

## 3. Frontend changes (AC27)

The front end follows the backend contract. Its spec is owned by the front-end repository: `speprove-fe/docs/specs/practice-assessment/` (`requirements.md`, `design.md`, `tasks.md`), on the branch of the same name. It also moves the practice and mock test code into one feature slice, `src/features/practice/`. This ticket is finished only when both specs are done.

### 3.1. What the screens receive now

| Old | New |
| :--- | :--- |
| `POST /attempt { forecastQuestionId, audioFileId, mode, speakingSessionId? }` | `POST /attempt { questionId, audioFileId, mockTestId? }` with an `Idempotency-Key` header (one UUID per recording, reused when the user presses submit again) |
| `/speaking-session`, `/speaking-session/:id/retry`, `/attempt/:id/retry` | `/mock-test` (no retry or re-score route) |
| `status` numbers (`0..3`, `0..4`) | strings `PENDING`, `SCORING`, `DONE`, `FAILED`; `NOT_STARTED`, `IN_PROGRESS`, `PROCESSING`, `COMPLETED`, `FAILED` |
| `scores`, `analysisMeta`, `retryCount` | `summary`, `failure { stage, code, message, at }` |
| attempt joined with the forecast question | `question` snapshot on the attempt and on each mock test item; `questionId` is the bank id |
| mock test `result` | `result.byPart`, `confidence`, `estimated` |
| `attempt:updated` payload with `currentStage` | `stages: [{ name, status }]` in the fixed order `ASR`, `AZURE`, `JUDGE` (`attempt:updated`, practice attempts only; `mock-test:updated` unchanged) |

## 4. Data flow

```mermaid
sequenceDiagram
  participant FE
  participant P as practice
  participant C as content
  participant B as billing
  participant A as assessment
  participant Q as BullMQ
  FE->>P: POST /attempt (Idempotency-Key)
  P->>C: getSummaries([questionId])
  P->>P: tx: create Attempt PENDING + charge
  P-->>FE: attempt
  P->>A: submit(attemptId, audio, question text)
  A->>Q: add scoring:attempt (jobId)
  Q->>A: worker runs stages ASR, AZURE, JUDGE
  A-->>P: onStageChanged
  P-->>FE: attempt:updated (stages)
  A-->>P: onCompleted or onFailed
  P->>P: set DONE or FAILED (+ refund rules)
  P-->>FE: attempt:updated
  Note over P,Q: practice:reconcile every interval: re-submit PENDING, fail stuck SCORING (with the refund)
```

## 5. Error handling and edge cases

| Case                                                        | Behavior                                                                                                                             |
| :---------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- |
| Same `Idempotency-Key` twice                                | second call returns the first attempt, one charge (AC13)                                                                             |
| Crash after commit, before enqueue                          | attempt `PENDING`; the reconciler re-submits; after `RECONCILE_MAX_TRIES` the attempt is `FAILED` (`JOB_LOST`) and refunded (AC14)   |
| Worker dies in a stage                                      | BullMQ re-delivers the job; finished stages are skipped; the stage runs again                                                        |
| Worker dies for good                                        | after the reconciler's `SCORING` limit the attempt is `FAILED` (`STAGE_TIMEOUT`) and refunded                                     |
| Two answers of a mock test fail in the same moment         | one conditional update wins; one refund, one `failures[]` entry written by the winner (AC19)                                         |
| A result arrives after the attempt or the test failed       | the conditional update matches nothing; no `DONE`, no score next to a refund (AC18, AC20a)                                          |
| An answer is submitted as the mock test fails               | it gets in before the failure (and the failure refunds the whole test) or is refused with `BAD_REQUEST`; never charged after the refund (AC20b) |
| The process dies between `FAILED` and the refund            | cannot happen: both are one transaction; it commits whole or not at all (AC18)                                                       |
| No words recognized                                         | `AZURE`, `JUDGE` `SKIPPED`, bands 1, `estimated`, status `DONE` (AC16a)                                                              |
| Question hidden after the test started                      | the test reads its snapshot (AC6)                                                                                                    |
| Hidden question's practice page or leaderboard              | 404 from the visibility check                                                                                                        |
| Mock test with one failed answer and others still `SCORING` | the test is `FAILED` and refunded at once; the other answers finishing later change nothing (AC19)                                  |
| Listener throws                                             | the runner logs it and continues; the stage records are the source of truth and the reconciler repairs a status that was not applied |

## 6. Risks and migration

- **Size.** The ticket is large. Tasks are ordered so each commit builds and tests: (1) characterization tests of the current behavior; (2) rename and model, statuses, snapshot, indexes; (3) split `assessment`, listener, stage runner, analysis and evidence; (4) failures, refund, reconciler, idempotency (re-score removed by Revision 1); (5) `Notifier`, configuration, seed, docs; (6) front end. Commits are squashed by meaning before the owner pushes.
- **AC12 versus the new storage.** The judge input must come out the same from the new stored shapes (section 2.8). The characterization tests are the guard; the fallback is described there.
- **Behavior changes that a learner sees:** empty or very short answers are scored with the lowest bands instead of a failure path (AC16a); a failed answer is refunded at once and there is no re-score; a mock test stops at the first answer that fails for good; a failed attempt shows no score.
- **Behavior that stays wrong and is out of scope:** `PART_GUIDANCE`, the prompt caps, the band weights and the confidence formula are unsourced product rules (recorded earlier); they are not touched here.
- **Migration:** none. The owner empties only `attempts`, `mocktests`, `attemptanalyses` and `attemptevidences` (the content and base data stay, no full `db:seed`). Existing documents of the old shapes are not readable by the new code. The credit logs of old attempts stay; they are history.
- **Bull Board and queue names** keep working; the job names change, so any old jobs in Redis must be cleared together with those four collections. The tasks list a Redis flush of the BullMQ prefix as a manual step for the owner, not something I run.

## 7. Needs the owner's approval

1. **One scoring job per attempt** instead of the three chained jobs (section 1.1).
2. **A new `getSummaries` method in `content`'s public `QuestionService`**, a `topicId` and `parentId` in `QuestionSummaryDto`, and changing the two random-selection exclusions in `content` to use bank ids (section 2.6). This touches `content` beyond calling its public API.
3. **Derived numbers are computed on read, not stored** (section 2.8), so `AttemptAnalysis.features` stays empty.
4. **Whisper `segments` and the transcripts `azureTranscript`, `normalizedReferenceText` are not kept** (section 2.8).
5. **The FE file list** in section 3 (rename of the `[speakingSessionId]` route folder and of three file families).
6. **New environment variables** in section 2.15 and their defaults.


## Deviations found while implementing

- Job id separator is `-`, not `:` (BullMQ restriction). Practice jobs (`practice:aggregate-mock-test`, `practice:reconcile`) run on a new `practice-queue`, one worker per queue name.
- `refreshStatus` waits until no attempt of the test is `PENDING` or `SCORING` before it marks the test `FAILED`, so `failures[]` lists every failed attempt.
- A test with one item moves `NOT_STARTED` to `PROCESSING` directly; `IN_PROGRESS` to `IN_PROGRESS` is the index advance.
- `WalletService.refund` returns nothing, so the refund notification has no amount.
- `audioUrl` is resolved only in the attempt detail and the leaderboard (at most 10 rows); the history list returns `audioFileId` to avoid N+1.
- The `AZURE` stage replaces `asr.cleanText` and `scoringText` with the display transcript built from the assessed words.

### Retry and resilience moved to the queue and the adapters

The first implementation looped inside `StageRunner` (own timeout, own `sleep` backoff, `attempts: 1`). That repeated what the repo already has, so it was replaced:

- **Retry and backoff** are the queue's: `ScoringProducer` allows `SCORING_JOB_ATTEMPTS` runs (one plus one retry per stage) with the `BaseProducer` exponential backoff (2 s). Each stage runs at most `STAGE_MAX_TRIES` (2) times, counted in its record. A retryable failure on the first try leaves the stage `RUNNING` and throws `StageRetryError` (rethrown by `AssessmentService.process`); a second failure ends the run. `DONE` stages are skipped on a rerun. `SCORING_STAGE_MAX_TRIES`, `SCORING_MAX_PROVIDER_CALLS` and `SCORING_RETRY_BASE_MS` are removed.
- **Timeout and circuit breaker** are the adapters': `groq-stt`, `groq-llm` and `azure-speech` each wrap the call in a `ResilienceClient` with `AI_TIMEOUT_MS`. `SCORING_STAGE_TIMEOUT_MS`, `withTimeout` and `StageTimeoutError` are removed. The Groq SDK's own retries are off (`maxRetries: 0`). An open breaker is never retried.
- **Logs** in the runner: a line per try, per finished stage, per retry and per final failure.
