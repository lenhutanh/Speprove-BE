# Data Dictionary

Every MongoDB collection of the backend, what it stores, its key fields, its relations and its indexes. The source of truth is the `*.model.ts` file of each module; this document is a reading guide. How data is stored and accessed is in [data persistence](./03-data-persistence.md).

## 1. Conventions

1.1. `_id` is an `ObjectId` in the database; repositories return it as `id`, a string. Every model has `createdAt`, `updatedAt`, `createdBy`, `updatedBy` and `version` from `createBaseSchema`; models that spread `SOFT_DELETE_FIELDS` also have `deletedAt` and `deletedBy` (`null` when live). The field lists below do not repeat them. The attempt `summary` and the mock test `result` carry the five bands (`overall`, `fluency`, `pronunciation`, `lexical`, `grammar`).
1.2. Statuses and kinds are small numbers or strings from the module's `*.constants.ts`.
1.3. A field named `<x>Id` is a reference to another collection and is resolved through that module's service.
1.4. "Unique" lists unique indexes. Other indexes are listed when they matter for a query.

## 2. Entity Relationships

```mermaid
erDiagram
    ACCOUNT }o--|| GROUP : "groupId"
    GROUP }o--o{ PERMISSION : "permissionIds"
    PERMISSION }o--|| PERMISSION_GROUP : "permissionGroupId"
    ACCOUNT ||--o| SESSION : "userId"
    ACCOUNT ||--o{ ACCOUNT_PROVIDER : "accountId"
    ACCOUNT ||--o{ CREDIT_LOG : "userId"
    ACCOUNT ||--o{ PAYMENT : "userId"
    PAYMENT }o--|| CREDIT_PACKAGE : "packageId"
    FORECAST ||--o{ FORECAST_TOPIC : "forecastId"
    TOPIC ||--o{ FORECAST_TOPIC : "topicId"
    FORECAST ||--o{ FORECAST_QUESTION : "forecastId"
    QUESTION ||--o{ FORECAST_QUESTION : "questionId"
    TOPIC ||--o{ QUESTION : "topicId (part 1)"
    THEME |o--o{ TOPIC : "themeId"
    THEME |o--o{ QUESTION : "themeId (part 2)"
    QUESTION ||--o{ QUESTION_VOCABULARY : "questionId"
    VOCABULARY ||--o{ QUESTION_VOCABULARY : "vocabularyId"
    ACCOUNT ||--o{ MOCK_TEST : "userId"
    FORECAST ||--o{ MOCK_TEST : "forecastId"
    MOCK_TEST ||--o{ ATTEMPT : "mockTestId"
    ACCOUNT ||--o{ ATTEMPT : "userId"
    QUESTION ||--o{ ATTEMPT : "questionId"
    ATTEMPT ||--o| ATTEMPT_ANALYSIS : "attemptId"
    ATTEMPT ||--o| ATTEMPT_EVIDENCE : "attemptId"
    FILE ||--o{ ATTEMPT : "audioFileId"
    FILE ||--o{ GENERATED_AUDIO : "fileId"
    ACCOUNT ||--o{ VOICE_ROOM : "hostId"
    ACCOUNT ||--o| LEARNING_PATH : "userId"
    ACCOUNT ||--o{ LEARNING_WEEK : "userId"
    ACCOUNT ||--o{ LEARNING_STAGE : "userId"
```

## 3. Identity and Access

### 3.1. `Account`

| Field             | Type           | Notes                                                                               |
| :---------------- | :------------- | :---------------------------------------------------------------------------------- |
| `username`        | string         | Unique, trimmed. Taken from the email before `@` at registration                    |
| `email`           | string         | Unique, lower case                                                                  |
| `password`        | string or null | `select: false`; bcrypt hash; `null` for a Google-only account                      |
| `fullName`        | string         |                                                                                     |
| `groupId`         | ref `Group`    | Required. Decides the permissions                                                   |
| `avatarId`        | ref `File`     |                                                                                     |
| `isSuperAdmin`    | boolean        | Returned to the client; not used for authorization                                  |
| `kind`            | number         | `ACCOUNT_KIND`                                                                      |
| `status`          | number         | `STATUS`: `PENDING 0`, `ACTIVE 1`, `LOCKED -1`, `DELETED -2`                        |
| `selectedVoiceId` | ref `Voice`    | Voice used for question audio                                                       |
| `balance`         | number         | Credit balance, changes only with a `CreditLog` row in the same transaction         |
| `onboardedAt`     | Date or null   | When the survey was answered the first time; `null` opens the survey in the web app |
| `phone`           | string or null | Optional phone number (8–15 digits, optional leading `+`)                           |
| `bio`             | string or null | Introduction, up to 150 characters; people of the same voice room read it           |
| `occupation`      | string or null | `OCCUPATION`: `PUPIL`, `STUDENT`, `WORKING`, `OTHER`                                |
| `interests`       | string[]       | Up to 3 of `INTEREST`                                                               |
| `targetBand`      | number or null | Optional target IELTS band (4.0–9.0, step 0.5)                                      |
| `examDate`        | Date or null   | Optional planned exam date (stored at UTC midnight, returned as `YYYY-MM-DD`)       |

### 3.2. `AccountProvider`

A sign-in method linked to an account (`provider` is `google`). Fields: `accountId`, `provider`, `providerId`, `email`. Unique: `(provider, providerId)` and `(accountId, provider)`.

### 3.3. `Session`

One refresh session per user. Fields: `userId` (unique), `sid` (unique), `token` (hash of the refresh token, unique), `refreshTokenId` (unique), `expiresAt`, `signedInAt` (a refresh does not change it), `lastUsedAt`, `revokedAt`, `revokedReason`, `deviceInfo`, `ipAddress`. A TTL index on `expiresAt` removes expired rows. See [authentication](./02-authentication.md).

### 3.4. `Group`, `Permission`, `PermissionGroup`

| Collection        | Key fields                                         | Unique         |
| :---------------- | :------------------------------------------------- | :------------- |
| `Group`           | `name`, `description`, `permissionIds`             | `name`         |
| `Permission`      | `name`, `description`, `code`, `permissionGroupId` | `name`, `code` |
| `PermissionGroup` | `name`                                             | `name`         |

3.4.1. The meaning of `code` is in [security and RBAC](./01-security-and-rbac.md).

## 4. Content

### 4.1. `Forecast`

A predicted exam period. Fields: `name`, `slug` (unique), `description`, `thumbnailId`, `quarter`, `year`, `isDefault`, `status` (draft and published values in `FORECAST_STATUS`). Unique: `(quarter, year)`; only one document may have `isDefault: true`.

### 4.2. `Topic`

A topic that groups Part 1 questions. Fields: `name` (1 to 150), `slug` (unique, follows the name), `status` (`DRAFT`, `ACTIVE`, `INACTIVE`; one made from the admin screen starts as `DRAFT`), `difficulty` (`CONTENT_DIFFICULTY`: `EASY`, `MEDIUM`, `HARD`; default `MEDIUM`, and a document without it counts as `MEDIUM`). `themeId` (ref `Theme` or `null`). Its Part 1 questions have the difficulty and the theme of the topic. Only admin responses contain them.

#### 4.2.1. `Theme`

A subject of the learning path, such as "Du lịch", that groups topics and cue cards. Fields: `name` (1 to 100, shown to learners), `slug` (unique, made at creation and kept after a rename, because import files use it), `order` (the order learners meet the themes in), `status` (`ACTIVE`, `INACTIVE`). A theme is hidden, never deleted. The seed adds 20 of them and changes none that exist; `pnpm db:assign-themes <file>` sets the theme and the difficulty of content that exists.

### 4.3. `Question`

One collection for the three IELTS parts, split by the discriminator `part` (1, 2 or 3).

| Part              | Extra fields                                                                                                                                                                                                                          |
| :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Common            | `content` (1 to 1000), `normalizedContent` (lower case, single spaces), `part`, `status` (`DRAFT`, `ACTIVE`, `INACTIVE`; one made from the admin screen or its import starts as `DRAFT`, one made by the forecast import as `ACTIVE`) |
| Part 1            | `topicId` (required)                                                                                                                                                                                                                  |
| Part 2 (cue card) | `category` (`PART2_CATEGORY`), `bulletPoints[]` (at most 10, each 1 to 300), `difficulty`, `themeId` (as in `Topic`; its Part 3 questions have the same)                                                                              |
| Part 3            | `parentId` (ref to another `Question`, required)                                                                                                                                                                                      |

Unique: `(part, topicId, parentId, normalizedContent)`. Index: `(part, status)`.

4.3.1. A question is offered to a learner only when it is `ACTIVE` and so is its topic (Part 1) or cue card (Part 3). Turning an entry off keeps its content and audio for what already refers to it; no route deletes a topic or a question.

### 4.4. `ForecastTopic`

Links a topic to a forecast with an `order`. Fields: `forecastId`, `topicId`, `order`. Unique: `(forecastId, topicId)`.

### 4.5. `ForecastQuestion`

Links a question to a forecast. Fields: `forecastId`, `forecastTopicId` (required for part 1), `questionId`, `part`, `order`. Unique: `(forecastId, questionId)`. Index: `(forecastId, part)`.

### 4.6. `Vocabulary`

A word or phrase of the catalog, entered by an admin and shared between questions. Fields: `text` (1 to 255), `normalizedText`, `type` (`NOUN`, `VERB`, `ADJECTIVE`, `ADVERB`, `PREPOSITION`, `CONJUNCTION`, `PHRASAL_VERB`, `PHRASE`, `IDIOM`), `ipaUs` and `ipaUk` (optional, 1 to 100, between slashes), `level` (`BASIC`, `INTERMEDIATE`, `ADVANCED`), `cefr` (`A1` to `C2`), `meaningVi` and `example` (1 to 500), `status` (`ACTIVE`, `INACTIVE`). Unique: `(normalizedText, type)`.

4.6.1. `cefr` is the label of a published word list (Cambridge English Vocabulary Profile or Oxford 3000/5000), or the admin's judgement for a phrase or an idiom with no label. The server derives `level` from it: A1-A2 `BASIC`, B1-B2 `INTERMEDIATE`, C1-C2 `ADVANCED`. A word made before `cefr` existed has a `level` only, until an admin edits it.

### 4.7. `QuestionVocabulary`

Attaches a word to a question. Fields: `questionId`, `vocabularyId`. Unique: `(questionId, vocabularyId)`. Index: `vocabularyId`. Deleting a word deletes its links in the same transaction.

## 5. Practice and Scoring

### 5.1. `MockTest`

A mock test of one to several questions (`MOCK_TEST_TYPE`: `mock_p1`, `mock_p2`, `mock_p3`, `full_test`), or a level test of the learning path (`LEVEL_TEST_TYPE`: `placement`, `milestone`, `mini`). Lists and statistics of mock tests read only the first group.

| Field                                        | Notes                                                                                                                                                                                                                                                                                    |
| :------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`, `forecastId`, `voiceId`, `type`    | Owner, the forecast the questions came from, the examiner voice, the type                                                                                                                                                                                                                |
| `items`                                      | The questions picked at creation: `order`, `part`, `questionId` and a `question` snapshot (`content`, `part`, `topicId`, `topicName`, `category`, `bulletPoints`, `parentId`, `parentContent`), and the `note` typed for a cue card. Editing or hiding a question does not change a test |
| `status`                                     | `NOT_STARTED`, `IN_PROGRESS`, `PROCESSING`, `RETRY` (level tests only: some answers are recorded again), `COMPLETED`, `FAILED` (strings, `MOCK_TEST_STATUS`)                                                                                                                             |
| `currentQuestionIndex`                       | Index of the next item to answer                                                                                                                                                                                                                                                         |
| `result`                                     | The five bands, `average` (the overall before rounding), `confidence`, `estimated` and `byPart` (the bands of each Part)                                                                                                                                                                 |
| `failures`                                   | One `{ attemptId, stage, code }` per failed attempt                                                                                                                                                                                                                                      |
| `startedAt`, `finishedAt`, `scoringQueuedAt` | `scoringQueuedAt` guards a single aggregation job                                                                                                                                                                                                                                        |
| `refundedAt`                                 | Set once, in the same transaction as `FAILED`, when the credit of the whole test is refunded                                                                                                                                                                                             |

Indexes: `(userId, status, createdAt)`, `(status, updatedAt)` for the reconciler, and `(forecastId, deletedAt)` for forecast analytics. Soft-deleted (`SOFT_DELETE_FIELDS`).

### 5.2. `Attempt`

One recorded answer, to a practice question or to an item of a mock test.

| Field                                 | Notes                                                                                                                                                                |
| :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`, `questionId`, `audioFileId` | Owner, the question bank id, the recording                                                                                                                           |
| `kind`                                | `PRACTICE`, `MOCK_TEST`, `LEVEL_TEST` (`ATTEMPT_KIND`), set by the server. Answers from before the field get it from `pnpm db:backfill-attempt-kind`                 |
| `mockTestId`, `forecastId`, `order`   | `mockTestId` is `null` for a practice attempt; `forecastId` links the forecast practiced or tested in (`null` on older records); `order` is the position in the test |
| `part`                                | 1, 2 or 3                                                                                                                                                            |
| `question`                            | Snapshot of the question at answer time (same shape as a test item)                                                                                                  |
| `status`                              | `PENDING`, `SCORING`, `DONE`, `FAILED` (strings, `ATTEMPT_STATUS`)                                                                                                   |
| `summary`                             | `overall`, `fluency`, `pronunciation`, `lexical`, `grammar`, `confidence`, `estimated`, `scoringVersion`, `transcriptPreview`                                        |
| `failure`                             | `{ stage, code, message, at }` of the last failure; `stage` is `ASR`, `AZURE`, `JUDGE` or `SUBMIT`                                                                   |
| `duration`                            | Audio length in seconds                                                                                                                                              |
| `refundedAt`, `reconcileTries`        | Set once, in the same transaction as `FAILED`, when the credit is refunded (practice only); how many times the reconciler re-queued a lost job                       |
| `isPublic`                            | Shared result link on or off                                                                                                                                         |
| `idempotencyKey`                      | From the `Idempotency-Key` header, at most 128 characters                                                                                                            |

Unique: `(mockTestId, order)` and `(mockTestId, questionId)` (only when `mockTestId` is set), and `(userId, idempotencyKey)` (only when a key is set). Other indexes: `(userId, questionId, mockTestId, createdAt)` for history, `(questionId, status, isPublic, summary.overall)` for the public leaderboard, `(status, updatedAt)` for the reconciler, `(userId, status, createdAt)` for the results of a learner, `(createdAt, userId, kind, mockTestId, part, status, summary.overall)` for the numbers of the admin dashboard, and `(forecastId, userId, mockTestId, part, status, summary.overall)` for forecast learning analytics.

### 5.3. `AttemptAnalysis`

The scoring record of one attempt (module `assessment`, 1 to 1, `attemptId` unique). Sections: `stages` (per stage `name` of `ASR`, `PRONUNCIATION`, `FEATURES`, `JUDGE`, `status` of `PENDING`, `RUNNING`, `DONE`, `FAILED`, `SKIPPED`, `startedAt`, `finishedAt`, `durationMs`, `tries`, `errorCode`), `asr` (`rawText`, `cleanText`, `scoringText`, `provider`, `model`, `confidence`, `avgLogprob`, `maxCompressionRatio`, `durationSec`), `features` (`featureVersion`, `audio`, `prosody`, `asrQuality`, `fluency`, `qualityFlags`), `judgements` (per-criterion band, `confidence`, `estimated`, strengths, limitations, aligned issues, plus optional `provider`, `deliveryScores`, `pronunciationVerifications`, and `tokenUsage`) and `versions` (pipeline version and the provider, model, config and prompt version of each stage). Raw provider payloads are not stored. The stages that fill it are in [AI scoring](../04-business-logic/01-ai-scoring.md).

### 5.4. `AttemptEvidence`

The facts measured from the audio (module `assessment`, 1 to 1, `attemptId` unique): `words` (`index`, `text`, `startTime`, `endTime`, `punctuationAfter`, in seconds), `pronunciation` (`source` of `'AZURE'` or `'GOP'`, optional `accentMatched`, `gopMean`, `npviVowel`, scores, optional immutable `rawScores`, and per-word/per-phoneme results including optional `rawScore`, `rawErrorType`, `gop`, and `editOp`), `pauses` and `audioDurationSec`. Fluency metrics are computed from these fields when needed, never stored.

### 5.5. `LearningPath`

The plan of a learner (module `learning-path`), one per account (`userId` unique). It is written only by `PathSyncService`, and every write checks and raises `revision`.

| Field                                                                        | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :--------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `studyDays`, `pace`                                                          | Weekdays 1 (Monday) to 7, 3 to 7 of them; `LIGHT`, `NORMAL`, `FAST`                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `phase`                                                                      | `STARTER` (level unknown), `ACTIVE`, `COMPLETED` (target reached). "Paused" is not stored: it means that the exam date has passed                                                                                                                                                                                                                                                                                                                                                                                      |
| `builtFor`                                                                   | The target band and exam date the path was computed for. The account holds the current ones                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `level`                                                                      | `overall`, `average`, the four criteria, `source` (`ENTERED`, `PLACEMENT`, `SAMPLE`, `MILESTONE`), `at`                                                                                                                                                                                                                                                                                                                                                                                                                |
| `startDate`                                                                  | First day, `YYYY-MM-DD` in Vietnam time. The weeks are counted from it                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `milestones`, `current`                                                      | Half bands to the target with their planned weeks; the one in progress with its start, minutes (`minutesDone`, counted but read by no rule), sessions and `triedInStep` (the stage in which its test did not pass)                                                                                                                                                                                                                                                                                                     |
| `measuredBand`                                                               | The highest band of a placement or milestone test, or `null`                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `step`                                                                       | The stage, `null` in the starter phase: `id` (the `refId` of its first reward), `number`, `plan` (the kinds of its sessions in order: `PART_1`, `PART_2`, `PART_3`, `REVIEW`, `MINI_TEST`, and `MIXED` for sessions of the first version), `sessionsPlanned`, `sessionsDone` (also the place in the plan), `themes` (`id`, `name`), `focus` (`part`, `criterion`, both can be `null`), `startedAt`, `scoresFrom` (start of the stage before), `missed`, `sessionsRewarded`, `testRewardId`, `miniTestId`, `testDoneBy` |
| `learnedThemeIds`, `themeRound`                                              | Themes learned in this round, and the number of the round. The list is emptied when every theme is learned                                                                                                                                                                                                                                                                                                                                                                                                             |
| `lastTestStep`, `paidTryLeft`                                                | Number of the stage in which the last milestone test was completed; a paid test that can be taken again for free                                                                                                                                                                                                                                                                                                                                                                                                       |
| `reminder`                                                                   | `isOn`, `hour` (6 to 22, Vietnam time), `breakReminders` (0 to 2, sent since the learner was last active), `testToldInStep` (the stage in which the open milestone test was told). Missing in a path that was not opened since the reminders exist: nobody writes to it                                                                                                                                                                                                                                                |
| `activeTestId`, `activeTestPaid`, `lastTest`, `placementDone`, `silentTests` | The open placement or milestone test, whether it was paid for, and what limits a new one                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `rewardedBands`, `news`                                                      | Bands already paid; the last 10 messages for the page                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

### 5.6. `LearningWeek`

One week of sessions, unique by `(userId, startDate, kind)`; `kind` is `STARTER` or `PATH`. It has the milestone `band`, the `focus` of the stage (`criterion`, `part`) and at most 7 `sessions`, each with `id`, `kind`, `stepId`, `number` (its place in the stage), `order`, `date`, `minutes`, `builtAt` (`null` until the session opens and gets its questions), `doneAt` and `tasks` (`type` of `ANSWER` or `REVIEW`, the question with its ids, `attemptId`, `before` (the answer that a review is compared with), `result`, `doneAt`). A review with nothing to review and a Mini test have no tasks. Old weeks are kept as the history: they can have the task types `REDO`, `VOCAB` and `MOCK`, and sessions without `id` and `kind`. A session that moved to the next week stays in the old one as it was. Prices are not stored.

### 5.7. `LearningStage`

One finished stage, written once in the transaction that ends it: `userId`, `number`, `plan`, `themes`, `focus`, `startedAt`, `endedAt`, `testId` and `report` (for each part the `practice` and the `test` score, `grown`, `weak`, `next`, `points`; `null` for a stage without a Mini test). The score of a stage, 70% practice and 30% test, is computed from `report.parts` and opens the milestone test; it is not stored. Unique: `(userId, number)`. Index: `(userId, testId)`.

## 6. Billing

### 6.1. `CreditLog`

The ledger. One row per balance change. Fields: `userId`, `type` (`plus` or `minus`), `amount`, `description`, `descriptionKey`, `descriptionMetadata`, `refType` (`payment`, `usage`, `manual`, `refund`, `reward`), `refId`, `balanceBefore`, `balanceAfter`. Index: `(userId, createdAt)`.

### 6.2. `CreditPackage`

A purchasable bundle (module `billing`). Fields: `amount` (price in VND, 1,000 to 10,000,000, a multiple of 100), `bonusPercent` (a whole percentage of the base credit, 0 to 100), `points` (the credit it gives, derived: `floor(amount / 100 * (100 + bonusPercent) / 100)`, written by the service only, 1 to 200,000) and `status` (`CREDIT_PACKAGE_STATUS`: `DRAFT`, `ACTIVE` or `INACTIVE`; a new package starts as `DRAFT`, and only a draft can be deleted, for good). Unique index `amount` (every status counts). Index `(status, amount)` for the public list. No soft delete and no name or description.

### 6.2a. `PricingRule`

The points charged for one action (module `billing`). Fields: `type` (`PRACTICE` or `MOCK`), `part` (1, 2, 3, or `null` for a whole mock test; `null` is valid only for `MOCK`), `points` (an integer from 1 to 1000). Unique index `(type, part)`. Seven rows exist, created by the seed; no route adds or deletes one. `createdBy`, `updatedBy` and the dates come from the base schema and show who changed a price last. A charge reads the row at the time it is made; the ledger keeps the amount charged.

### 6.3. `Payment`

A PayOS payment. Fields: `userId`, `orderCode` (unique), `externalId` (the PayOS link id), `packageId`, `amount`, `points`, `method`, `status` (`pending`, `success`, `canceled`, `expired`), `expiresAt`, the bank transfer data (`qrCode`, `accountName`, `accountNumber`, `bin`, `description`), `paidAt` (when the backend granted the credit), `amountPaid` (only while PayOS received something but less than `amount`; removed when the payment is settled), `bankReferences`. Indexes: `(userId, createdAt)`, `(createdAt, _id)` for the admin list, `(status, expiresAt)`, `(status, paidAt, amount)` for the revenue of the admin dashboard, one pending payment per `(userId, packageId, method)`, and `bankReferences` (unique when set).

## 7. Files and Audio

### 7.1. `File`

Metadata of a file in object storage. No URL is stored: it is built from `storageKey` when read ([file design](../specs/file/design.md), section 1.7).

| Field                                   | Notes                                                                            |
| :-------------------------------------- | :------------------------------------------------------------------------------- |
| `ownerId`                               | The uploader; `null` for files made by the server                                |
| `purpose`                               | `SPEAKING_AUDIO`, `AVATAR`, `FORECAST_THUMBNAIL`, `TTS_AUDIO`, `CHAT_ATTACHMENT` |
| `visibility`                            | `PUBLIC` or `PRIVATE`: the bucket the file lives in                              |
| `status`                                | `PENDING_UPLOAD`, `READY`, `REJECTED`, `EXPIRED`, `DELETED`                      |
| `storageKey`                            | `{fileId}.{ext}`, unique, the same in every bucket                               |
| `originalName`, `mimeType`, `sizeBytes` | Sanitized name, detected type, real size                                         |
| `checksumSha256`, `rejectReason`        | Optional                                                                         |
| `claimedAt`                             | Set when another module attaches the file; unclaimed files expire after 24 hours |

Indexes: `storageKey` (unique), `(ownerId, status)`, `(status, createdAt)`.

### 7.2. `Voice`

A text-to-speech voice of the catalog, curated by an admin from the engine's English voices. The bounds come from `VOICE_LIMITS` and are the same in the model and in the Zod schemas.

| Field       | Type    | Rule                                                                                                                |
| :---------- | :------ | :------------------------------------------------------------------------------------------------------------------ |
| `name`      | string  | 1 to 50 characters, trimmed, unique ignoring case (index with collation `en`, strength 2)                           |
| `voiceCode` | string  | 1 to 64 characters, unique, the engine's spelling, matches `VOICE_CODE_RULE` (`<lang>-<locale parts>-<Name>Neural`) |
| `gender`    | string  | `VOICE_GENDER`: `FEMALE` or `MALE`, from the engine                                                                 |
| `locale`    | string  | 2 to 16 characters, from the engine (`en-US`)                                                                       |
| `speed`     | number  | Multiplier of the engine's rate, 0.5 to 2, at most two decimals, default 1                                          |
| `pitch`     | number  | Percent change of the engine's pitch, integer from -20 to 20, default 0                                             |
| `status`    | string  | `VOICE_STATUS`: `DRAFT`, `ACTIVE` or `INACTIVE`; a new voice starts as `DRAFT` and only a draft can be deleted      |
| `isDefault` | boolean | Default `false`; a partial unique index keeps at most one default, and the service keeps it active                  |

There is no soft delete and no route deletes a voice. The sample audio is not stored on the voice: it comes from the `GeneratedAudio` cache (fixed sample text in `VOICE_SAMPLE_TEXT`). Changing `speed` or `pitch` changes the cache key, so every text of that voice is generated again the first time it is played (the old audio stays in the cache, unused).

### 7.3. `GeneratedAudio`

The cache of text-to-speech audio, owned by `tts`. Fields: `cacheKey` (unique: SHA-256 of the text with whitespace collapsed and case kept, `voiceCode`, speed and pitch), `fileId` (a `TTS_AUDIO` file of `file`, no ref), `text`, `voiceCode`. Any caller asking for the same text with the same voice parameters reuses the stored file. Rows are kept (no cleanup); rows written before `refactor/tts` have an older key and are never hit.

## 8. Voice Rooms

### 8.1. `VoiceRoom`

A practice room for several speakers. Fields: `title` (at most 100), `topicType`, `level`, `maxParticipants` (2 to 10), `isPrivate`, `inviteCode` (only of a private room), `hostId`, `memberIds` (people who were let in), `removedUserIds` (people the host removed, who cannot come back), `status`, `startedAt`, `endedAt`, `speakingPolicy`, `questionPinPolicy`, `welcomeMessage`, `pinnedQuestionId`. Indexes: `(status, createdAt)`, `(hostId, status)`.

## 9. Notifications

### 9.1. `Notification`

In-app and push notification records (`notifications` collection).

| Field              | Notes                                                                                                                                                                                                                                                                             |
| :----------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`           | `Account` reference (required)                                                                                                                                                                                                                                                    |
| `type`             | For learners: `payment_succeeded`, `mock_test_completed` (also a level test), `assessment_failed_refunded`, `level_test_failed`, `path_reminder`. For staff: `payment_overdue`, `payment_underpaid`, `scoring_failing`, `forecast_missing`. Nothing creates `system_announcement` |
| `title`, `body`    | Display title and message body                                                                                                                                                                                                                                                    |
| `refType`, `refId` | Optional domain link (`payment`, `mock_test`, `attempt`, `system` + `ObjectId`)                                                                                                                                                                                                   |
| `refCode`          | Optional: what people call the linked thing (`SP<orderCode>` of a payment), so that a click can search for it                                                                                                                                                                     |
| `readAt`           | `Date \| null` (default `null`)                                                                                                                                                                                                                                                   |
| `idempotencyKey`   | Optional unique sparse key preventing duplicate records/pushes on retries                                                                                                                                                                                                         |

Indexes: `(userId, createdAt desc)`, `(userId, readAt)`, `createdAt` TTL (90 days).

### 9.2. `DeviceToken`

Registered Firebase Installation IDs (`device_tokens` collection) for `ANDROID` and `WEB` clients, at most 10 per user.

| Field          | Notes                                                |
| :------------- | :--------------------------------------------------- |
| `userId`       | `Account` reference (required)                       |
| `fid`          | Firebase Installation ID (required, unique)          |
| `platform`     | `ANDROID` or `WEB`                                   |
| `deviceId`     | Optional client device identifier for token rotation |
| `lastActiveAt` | Last registration/refresh timestamp                  |

Indexes: `(userId)`, `(fid)` unique, `(userId, deviceId)` unique partial when `deviceId` exists.

## 10. Not Stored in MongoDB

10.1. Pending registrations, OTP codes, reset tokens, OAuth state, socket tickets and rate-limit counters live in Redis with a time limit ([data persistence](./03-data-persistence.md), section 6).
