# Learning Path v2: Design (Backend and Frontend)

> Implements [requirements.md](./requirements.md). Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**).
> Status: **Approved** by the owner (step 2, 2026-12-25). **Amended on 2026-12-27** for section 10 of the requirements, approved by the owner on the same day. Section 10 lists what changes in the code. Tasks: [tasks.md](./tasks.md).
> Changes the design of [learning-path](../learning-path/design.md), called "v1". What this document does not name stays as in v1: sync on read, the `revision` lock, the starter phase, the diary.

---

## 1. Overview

### 1.1. Approach

The v1 machine stays: one operation, **sync**, reads the path and the scored answers, computes the next state with pure functions, and saves it when something changed. Three things are new.

1. **The stage has a plan.** `step` (the stage) stores the ordered list of its sessions, for example `PART_1, PART_2, PART_3, REVIEW, ..., MINI_TEST`. Sessions are done in order (AC13), so `sessionsDone` is also the position in the plan. There is no other place that decides what comes next.
2. **Questions are chosen when a session opens**, not when the week is built. A change of pace, band, forecast or a hidden question then only concerns the session that is open now. This gives AC20, AC30 and the change of a quarter during a stage without a rule for each. v1 already shows only the next session, so the learner sees no difference.
3. **One read gives every score**: the latest scored answer of each question of the learner. The stage score, the practice average on the page, the suggested band, the list "Nên ôn" and the choice of new questions all use it, so they can never disagree. The milestone test uses the scores of the finished stages (2.4.8).

### 1.2. Alternatives Considered

| Alternative                                                              | Why it was rejected                                                                                                                           |
| :----------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------- |
| Choose all questions of the stage when it starts                         | Needs repair rules for a new pace, band, forecast, hidden question. A stage lasts two weeks or more                                           |
| A collection for the running stage                                       | It is always read and saved with the path, under the same `revision`. Only finished stages get a collection (2.2.3), because they are history |
| Store the list "Nên ôn"                                                  | It is a filter on the latest scores. A stored copy can be wrong                                                                               |
| A new attempt document when an answer of a test is recorded again (AC33) | Two unique indexes allow one attempt per question of a test, and every statistic would count both                                             |
| The Mini test in the field `activeTestId`                                | An unfinished Mini test would block the milestone test                                                                                        |

## 2. Backend Changes [BE]

### 2.1. Files

| Module          | Change                                                                                                                                                                                                                                                                                                                                                                |
| :-------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `content`       | New `theme/` (model, repository, service, controller, route, validation, DTO, mapper). `themeId` on `Topic` and on the Part 2 question. Theme in the catalog, the admin lists and forms, the imports. `ContentUnitService.findPracticeLinks`                                                                                                                          |
| `practice`      | Level test `mini`; size of `milestone`; status `RETRY`; `LearnerResultService.listLatestAnswers` and `listByTest`                                                                                                                                                                                                                                                     |
| `assessment`    | `restart(input)`: scores an attempt again from zero (2.6). `findLimitations(attemptIds)` for "Nên ôn" (2.4.7)                                                                                                                                                                                                                                                         |
| `billing`       | Two ledger notes: Mini test reward, paid milestone test                                                                                                                                                                                                                                                                                                               |
| `learning-path` | New rules `split`, `plan`, `score`, `review`, `theme`; `recipe`, `focus`, `week`, `content-choice`, `level-test`, `milestone`, `progress` and `goal` change; `WeekPlanner` moves the path forward (`advance`); start and end of a stage are the pure rules of `rules/stage.util.ts`; `PathReviewService` reads "Nên ôn"; new collection `learning_stages`; new routes |
| `scripts`       | `seed.ts`: 20 themes and the `THEME:*` permissions. New `assign-themes.ts` (2.3.4)                                                                                                                                                                                                                                                                                    |

Removed from `learning-path`: the budget rule (AC21), the wait after a test (AC28), blocks and recipes, `replaceHidden`, credits per week.

### 2.2. Data Model

#### 2.2.1. `Theme` (new, in `content`)

| Field    | Type and rule                                                                         |
| :------- | :------------------------------------------------------------------------------------ |
| `name`   | string, required. Shown to learners, in Vietnamese                                    |
| `slug`   | string, unique. Made when the theme is created, stays after a rename. Used by imports |
| `order`  | number                                                                                |
| `status` | `ACTIVE` or `INACTIVE`. No delete route                                               |

`Topic.themeId` and `Part2Question.themeId`: ObjectId or `null` (default). A Part 3 question follows its cue card. Vocabulary is not touched.

Seed, in this order (`$setOnInsert`, so later changes of an administrator stay):

`family-and-friends` Gia đình và bạn bè, `body-and-mind` Cơ thể và tinh thần, `health-and-food` Sức khỏe và ăn uống, `lifestyle-and-leisure` Lối sống và giải trí, `study` Học tập, `language-and-communication` Ngôn ngữ và giao tiếp, `travel` Du lịch, `time-and-history` Thời gian và lịch sử, `nature` Thiên nhiên, `space-and-science` Vũ trụ và khoa học, `buildings-and-homes` Nhà cửa và công trình, `technology` Công nghệ, `modern-world` Thế giới hiện đại, `city-life` Đời sống thành phố, `environment` Môi trường, `energy` Năng lượng, `business-and-work` Kinh doanh và công việc, `law` Pháp luật, `media` Truyền thông, `arts` Nghệ thuật.

#### 2.2.2. `LearningPath`

| Field             | Change                                                                                                                    |
| :---------------- | :------------------------------------------------------------------------------------------------------------------------ |
| `step`            | `null` in the starter phase (AC44). New fields below                                                                      |
| `measuredBand`    | new: number or `null`. The highest band of a placement or milestone test (AC34)                                           |
| `learnedThemeIds` | new: themes learned in the current round. Emptied when all are learned (AC4)                                              |
| `themeRound`      | new: 1 for the first round                                                                                                |
| `paidTryLeft`     | new: a paid milestone test expired or was silent, so the next one costs nothing (AC32)                                    |
| `current`         | `waitFrom` is replaced by `triedInStep`: the number of the stage in which the last milestone test did not pass, or `null` |
| `lastTestStep`    | new: the number of the stage in which the last milestone test was completed, or `null` (AC27)                             |

`step`:

| Field                                             | Meaning                                                                                                       |
| :------------------------------------------------ | :------------------------------------------------------------------------------------------------------------ |
| `id`, `number`, `sessionsPlanned`, `sessionsDone` | as in v1                                                                                                      |
| `plan`                                            | session kinds in order: `PART_1`, `PART_2`, `PART_3`, `REVIEW`, `MINI_TEST`; `MIXED` for sessions built by v1 |
| `themes`                                          | `{ id, name }[]`, 0 to 3                                                                                      |
| `focus`                                           | `{ part, criterion }`. `part` is `null` when no session moved, `criterion` is `null` without a score          |
| `startedAt`, `scoresFrom`                         | start of this stage; start of the stage before it, for AC27                                                   |
| `missed`                                          | sessions missed on their day (AC51)                                                                           |
| `sessionsRewarded`                                | the first 10 credits were paid                                                                                |
| `testRewardId`                                    | id for the ledger entry of the second 10 credits (2.9)                                                        |
| `miniTestId`                                      | the open Mini test                                                                                            |
| `testDoneBy`                                      | the Mini, mock or milestone test that closed the test of the stage, or `null`                                 |

#### 2.2.3. `LearningStage` (new collection `learning_stages`)

One document for each finished stage, written once in the transaction that ends it: `userId`, `number`, `themes`, `plan`, `focus`, `startedAt`, `endedAt`, `testId`, `report`. Unique index `{ userId, number }`; index `{ userId, testId }`. `report` is `null` only for a stage without a Mini test, from v1 or from before the amendment:

```ts
type StageReport = {
  parts: { part: PartKind; practice: number | null; test: number | null }[]
  grown: Criterion | null // the highest rise from practice to test, only when above 0
  weak: Criterion | null
  next: { part: PartKind | null; criterion: Criterion | null }
  points: number
}
```

#### 2.2.4. `LearningWeek`

A session gets `id`, `kind`, `stepId` and `number` (its place in the stage). `tasks` may be empty: a session that is not open yet, a review with nothing to review, and the Mini test. `TASK_TYPE` gets `REVIEW`. `VOCAB`, `REDO` and `MOCK` stay for old weeks and are not created any more. `focus` and `band` stay for the diary.

### 2.3. Content

2.3.1. The catalog unit gets `themeId`, and the catalog gets `themes` (active, in order). `listOffered` and `getActiveDifficulties` read the new field.

2.3.2. `findPracticeLinks(questionIds)` gives the address of the practice page (`forecastSlug`, `forecastQuestionId`) for questions a learner already knows: the active forecast first, else the newest published one that has the question. Hidden questions are left out. So a weak question of an earlier quarter can stay in "Nên ôn" (AC52).

2.3.3. `GET /theme` gives, for the active forecast, the Part 1 questions, cue cards and Part 3 questions of each theme by difficulty, `isEnough`, and the number of topics and cue cards without a theme (AC3). A default stage (30 minutes, from band 5.0) needs 8 Part 1 questions, 3 cue cards and 6 Part 3 questions. `content` cannot import `learning-path`, so it holds these three numbers, and a test in `learning-path` checks that they equal its own rule.

2.3.4. An import uses an existing topic or question as it is, so it cannot add a theme to the Q3 content. `src/scripts/assign-themes.ts <file> [--apply]` sets theme and difficulty from the reviewed file (Q2 of the requirements), by topic slug and normalized cue card. Without `--apply` it only prints what would change, as `backfill-attempt-kind.ts` does. The owner runs it. New imports accept an optional `theme` (slug) for each topic and cue card; an unknown slug gives `422`.

### 2.4. Rules

All rules are pure functions in `rules/`. The numbers are in `learning-path.constants.ts` (requirements 2.5).

#### 2.4.1. Plan of a stage (AC7 to AC9, AC13)

Every number stands in `learning-path.constants.ts`:

| Constant                | Value                                                                                                                                                                                                                                        |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BAND_RANGES`           | One row for each range, found by `band < below`: 5, 7, no limit. A row has the practice minutes of each part (45 / 20 / 15, then 30 / 30 / 30 twice), `part1Less` (1, 0, 0), `minGapToMove` (`null`, `1`, `0.5`) and the difficulties (AC14) |
| `QUESTIONS_PER_SESSION` | By pace and part: 3 / 1 / 2, 4 / 1 / 3, 5 / 1 / 4                                                                                                                                                                                            |
| `MINUTES_PER_QUESTION`  | 4 / 10 / 5                                                                                                                                                                                                                                   |
| `SESSIONS_PER_REVIEW`   | 4                                                                                                                                                                                                                                            |

`split.util.ts`, `splitSessions({ pace, band, scores })`:

1. Sessions of a part = `ceil(practice minutes / (questions x minutes per question))`.
2. WHEN `minGapToMove` is not null, every part has a score and the gap is at least `minGapToMove`: one session from the strongest to the weakest part. WHEN Part 3 would then have more than one session above Part 2, it comes from Part 1.
3. `weakPart` is the part that got the session, else `null`.

`orderParts` stays. `plan.util.ts`, `planStage(counts)`, puts a review after learning session `floor(i x n / reviews)` for each `i`, and `MINI_TEST` at the end. The study days are no input any more. [schedules.md](./schedules.md) shows every plan.

`equalSplit` and `kindsOf` stay for the conversion of a v1 path (6.1) only.

#### 2.4.2. Scores (AC10, AC11)

`score.util.ts`, from the latest answers with words:

1. `practice` = for each part and criterion, the average over the questions answered since `step.startedAt` and before the test started. A part with fewer than 2 such questions takes older ones, newest first, until it has 2 or none are left.
2. `test` = the same averages over the answers of the test.
3. Stage score = `0.7 x practice + 0.3 x test`. When a part has no test answer it is `practice`; without practice it is `test`.
4. Part score = average of its 4 criteria. Criterion score = average of its parts. Nothing is rounded.

The first stage uses step 1 with all answers until now, which are those of the placement test or the starter week. A learner without any scored answer gets no scores, so no session moves.

#### 2.4.3. Themes of a stage (AC4, AC5)

1. Candidates: active themes in their order, without the learned ones and without those that have no content at all. When none is left, the round ends: `learnedThemeIds` is emptied and `themeRound` goes up.
2. Add the next candidate until the stage has enough Part 1 questions, cue cards and Part 3 questions for its plan and pace, or until it has 3 themes.
3. In round 1 only questions not practiced yet count, later all of them.
4. A question counts when its difficulty is at most one level away from the wanted ones, so only `HARD` below band 5.0 is left out. The choice of 2.4.4 still takes the right difficulty first.

The themes join `learnedThemeIds` when the stage ends. Without any usable theme, `themes` is empty and the whole catalog is used (AC5).

Step 2 and step 4 make AC5 more exact. Without them a learner below 5.0 would get up to 20 themes at once, because all content of Q3 has the default difficulty `MEDIUM` today.

#### 2.4.4. Questions of a session (AC12 to AC14)

`ContentChoice` works on questions instead of units. It gets the units of the themes of the stage, the last day each question was spoken, and the questions already in the open week. A candidate that is already done in this stage always comes last. Then:

| Kind     | Order of preference                                                                                                                                       |
| :------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PART_1` | theme, not practiced, **the topic spoken last in this stage**, difficulty, easier first, practiced longest ago, random                                    |
| `PART_2` | theme, not practiced, difficulty, easier first, practiced longest ago, random. One cue card, no Part 3 question                                           |
| `PART_3` | **cue cards spoken in this stage: the ones without a Part 3 answer in this stage first, the one spoken last first**; then as `PART_2` for the other cards |

"Spoken last" and "without a Part 3 answer" are read from the last time each question was spoken, so nothing new is stored. A repeat counts as spoken: a cue card repeated in a review can become the one spoken last. That is wanted, because the learner has just talked about it.

One topic or card is finished before the next one fills the session, as before. When the themes have nothing left, the rest of the catalog is used. In the last 30 days before the exam, units not practiced yet come before the theme (Q1).

#### 2.4.5. Opening and closing sessions (AC13, AC15, AC18)

In each sync, starting with the first unfinished session of the week:

1. A session without questions gets them now (`builtAt` = now).
2. A scored answer with words, sent after `builtAt`, closes the task with the same question. It does not matter where the learner opened the question (AC15).
3. When all tasks are done the session is done, `sessionsDone` goes up, and the next session of the week opens. The loop stops at the first session that is not done.

A review session gets the first questions of the list "Nên ôn" as `REVIEW` tasks. As long as none is spoken they are chosen again on a new day (answers are read first, so one from the evening before is not lost), so a review opened on Wednesday evening is fresh on Thursday. After that they stay, with their old and new score. Only the learner closes it (`PUT /session/:id/finish`), also when no question was repeated or the list is empty (AC53).

**New week.** The week takes the next kinds of the plan, one for each study day left, without a limit on sessions with new questions. A session that was opened but not finished moves with its questions, its answers and its `builtAt`; the old week keeps a copy for the diary. Each unfinished session of the old week, and each study day of a week the learner did not visit at all, adds 1 to `missed`. When a stage ends inside a week, the next stage fills the study days left (AC19).

#### 2.4.6. End of a stage (AC23, AC24, AC41, AC54)

The stage ends when its last session is done: the Mini test is completed or replaced (AC31, Q1). It cannot be skipped: `finishSession` accepts a session of the kind `REVIEW` only and answers `409` for the others (AC49). In one sync: compute the scores, write the `LearningStage`, pay, build the next stage, open its first session if the week has a day left.

- 10 credits when the last session with new questions is done, 10 more with the test.
- A test with words in less than half of its answers does not end the stage: `miniTestId` is cleared, and the learner takes it again (v1 `isSilent`).
- `missed` of 3 or more adds the news `MANY_MISSED`, unless the schedule already has 3 days. The FE shows a news item once.
- The Mini test follows AC18 like every session: it opens in the week that holds it.

#### 2.4.7. "Nên ôn" (AC52)

`review.util.ts`, `listToReview({ latest, spokenDays, band, today, since })`:

1. Take the latest answers sent since `step.startedAt` with a score below the learning band.
2. `days` = the number of different days (Vietnam time) on which the question was spoken in this stage. Due day = day of the latest answer + 1, 3 or 7 days for `days` = 1, 2, 3 or more (`REVIEW_INTERVALS`).
3. Keep those whose due day is today or earlier. Sort by due day, then by score, then by time.

`spokenDays` comes from `LearnerResultService.listScored(userId, { since: step.startedAt, withWords: true })`, which exists. `PathReviewService` reads it, so only the page and an opening review session pay for this read. Without a stage the list is empty.

When the list is empty, a review session suggests the questions of this stage not spoken for longest (`listLongestAgo`, with the same `since`). `pickForReview` takes the first ones that fit: 3 without a cue card, or 4 with one at most.

"One thing to improve" is the first limitation the judge wrote for the lowest criterion of that answer. The prompt asks for these in Vietnamese and with evidence from the answer. `AssessmentService.findLimitations(attemptIds)` reads them for the shown items only. An answer without one shows the sentence the FE already has for that criterion.

#### 2.4.8. Milestone test (AC26 to AC32)

The **score of a finished stage** is the average of its three part scores, each `0.7 x practice + 0.3 x test`. Both numbers are in `LearningStage.report.parts`, not rounded, so nothing new is stored. The average is rounded down to one decimal, as the page shows it: a page that shows 5.5 always has the test of 5.5. A stage without a report has no score.

A stage **qualifies** when its number is at least `lastTestStep` (or 1 without a test) and its score reaches the milestone. A milestone is also **due** when `today >= addWeeks(current.startedAt, plan.weeks - 1)` and `current.minutesDone` reaches at least half its planned minutes. After a failed try (`triedInStep !== null`), a new try is paid while `step.number <= triedInStep` and becomes free again once one more stage finishes (`step.number > triedInStep`). Any qualifying stage keeps the early offer open, so a weaker stage later does not take it away.

| Case, not in maintenance                      | Price                                   |
| :-------------------------------------------- | :-------------------------------------- |
| Failed before, `step.number <= triedInStep`   | full mock test, or 0 with `paidTryLeft` |
| Failed before, `step.number > triedInStep`    | free                                    |
| First try, a stage qualifies OR milestone due | free                                    |
| First try, neither                            | no offer                                |

`PathSyncService` reads the finished stages from `lastTestStep`, or from the stage before the running one when that is lower, with the index `{ userId, number }`. It adds the ones that this sync ends and gives them to the rules as `stageScores: { number, score, testId }[]`. The same list gives the score on the page (AC36) and the link to the last report, so `findLastReport` goes. `milestoneOffer` needs neither the date nor the latest answers any more. `current.minutesDone` stays in the document and is still counted, but no rule reads it.

Result against the learning band:

| Result                                    | Effect                                                                                                                                                              |
| :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Above it                                  | Learning and measured band = result. Next milestone above it. 50 credits for each band not rewarded yet, at most 100, in one ledger entry. The stage keeps its plan |
| Not above it, but above the measured band | The measured band rises, the learning band stays, the page suggests the measured one (AC35). `triedInStep` = this stage                                             |
| Not above both                            | `triedInStep` = this stage                                                                                                                                          |

**AC31 made exact:** a milestone test closes the test of the running stage only when at least one session of that stage is done. Else a learner who takes the milestone test right after a Mini test would lose the Mini test of the next stage. The scores of the milestone test then take the 30%, and its answers are left out of `practice`.

**24 hours (AC32):** a milestone test that is not completed 24 hours after it was created is dropped by the next sync. It is not a try; when it was paid, `paidTryLeft` is set. `AttemptService` refuses an answer to such a test, so it cannot be finished by its address. A test in `PROCESSING` or `RETRY` never expires.

**Notes from the implementation:**

- `activeTestPaid` in the path remembers that the open test was paid for, so the sync can set `paidTryLeft` when it is dropped or silent.
- The practice average on the page before the first stage ends is rounded down to 1 decimal too. It opens no test.
- A placement test is not offered any more when a test has measured a band. When both could be offered, the milestone test comes first.
- A silent Mini test keeps its id until the next one replaces it, so the page can say why it did not count. There is no limit to how often it is taken again.
- The recording of a failed answer stays in storage when it is replaced; it is not marked as deleted.
- The FE shows a paid test on the card of the goal and on the result page only, never as a notice above the session.

### 2.5. Level Tests in `practice`

2.5.1. `LEVEL_TEST_TYPE.MINI = 'mini'`. It is free like the other level tests and is not in the mock test history.

2.5.2. `LevelTestService.draft` gets a request instead of a list of units:

| Kind        | Questions                                                                                                                                                                                                                                           |
| :---------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `placement` | as in v1: 3, 1, 2                                                                                                                                                                                                                                   |
| `milestone` | 9 Part 1 (3 topics x 3), 1 cue card, 4 Part 3: not practiced from the given themes, then not practiced from others, then practiced longest ago (AC26). When no card has 4 Part 3 questions, the card with the most is taken and the test is shorter |
| `mini`      | the ids chosen by `learning-path`: 3 Part 1, 1 cue card, 2 Part 3 of this stage. Longest not spoken first (by day, random within a day). Part 3 of that cue card first, then of other cards, then a new one of that card (AC22)                     |

2.5.3. `listLatestAnswers(userId, { exceptTestId? })`: one aggregation, the newest `DONE` attempt with words of each question: question, part, unit, content, scores, test, time. It uses the index `{ userId, status, createdAt }`. It replaces `getPracticedUnits` in the path.

### 2.6. A Failed Answer in a Level Test (AC33)

Today one failed answer ends the whole test. For level tests this changes; paid mock tests keep the refund of today.

```mermaid
stateDiagram-v2
    IN_PROGRESS --> PROCESSING: last answer sent
    PROCESSING --> COMPLETED: all answers scored
    PROCESSING --> RETRY: all settled, at least one failed
    RETRY --> PROCESSING: every failed answer recorded again
```

1. `failMockTestAttempt` for a level test only marks the attempt `FAILED`. The other answers go on.
2. When no answer is waiting any more and one failed, the test becomes `RETRY`. The learner gets the notification that exists for a failed level test, with a new text.
3. In `RETRY`, `GET /mock-test/:id/current-question` gives the first failed question. Sending an answer sets the **same** attempt back to `PENDING` with the new recording, in one transaction (`FAILED` to `PENDING` is allowed only here).
4. **Trap found in the code:** `AnalysisStore.startRun` keeps every stage that was done before. A new recording would be judged with the transcript of the old one. So `AssessmentService.restart` clears the stages, transcript, features, judgements and evidence, and raises `runs`, which also gives the job a new id.

`RETRY` is a new value of the mock test status. Clients that list the statuses must know it: FE in this change; the Android app is out of scope and must be checked before release.

### 2.7. API

All under `/api/v1`. Permissions of `/theme` are `THEME:LIST`, `THEME:CREATE`, `THEME:UPDATE`; the other new routes are for the signed-in learner.

| Method and path                                               | Request                                                                             | Answer                                                                                                                                                                                                                       |
| :------------------------------------------------------------ | :---------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /learning-path/me`                                       |                                                                                     | `LearningPathDto`, below                                                                                                                                                                                                     |
| `PUT /learning-path/goal`                                     | as v1                                                                               | `422` (`REQ_001`, field `speakingBand`) for a band below the measured one                                                                                                                                                    |
| `GET /learning-path/pace-options`                             | `from?`, `target?`, `examDate?`                                                     | per pace and days: `weeks`, `totalWeeks`, `fits`, `reachableBand` or `null`. `credits` stays for the page that sells credits, which tells how long a package lasts; the survey and the goal form do not show it (AC37, AC39) |
| `POST /learning-path/test`                                    | `{ kind?: 'placement' \| 'milestone' \| 'mini', acceptedPoints?: number }`          | `{ mockTestId }`. `409` when that test is not open, or when it costs something else than `acceptedPoints` (default 0). `BUS_003` when the balance is too low                                                                 |
| `PUT /learning-path/session/:id/finish`                       |                                                                                     | `LearningPathDto`. Closes a review session. `409` for another kind, also for the Mini test, or a session that is not open                                                                                                    |
| `GET /learning-path/review`                                   | `page`, `limit`                                                                     | page of review items                                                                                                                                                                                                         |
| `GET /learning-path/report/:testId`                           |                                                                                     | the report of the stage that this test closed, `404` when there is none                                                                                                                                                      |
| `PUT /learning-path/task/:id/complete`                        |                                                                                     | removed                                                                                                                                                                                                                      |
| `GET /theme`, `POST /theme`                                   | `name`                                                                              | list with the counts of 2.3.3; the new theme, last in the order                                                                                                                                                              |
| `PUT /theme/:id`, `PUT /theme/:id/status`, `PUT /theme/order` | `name`; `status`; `ids` (all of them)                                               |                                                                                                                                                                                                                              |
| Topic and question routes, imports                            | `themeId` in create and update, `theme` in imports; filter `themeId` (id or `none`) | `theme: { id, name } \| null` for administrators                                                                                                                                                                             |

Changed parts of `LearningPathDto`:

```ts
type ReviewItemDto = {
  question: PathQuestionDto // with the address of the practice page
  part: PartKind
  band: number
  attemptId: string
  improve: { criterion: Criterion; text: string | null } | null
  spokenAt: Date
}

type LearningPathDto = {
  level: PathLevelDto & { measured: number | null; practice: number | null; stageScore: number | null } // stageScore: the newest finished stage (2.4.8). Both 1 decimal
  test: { kind; state; mockTestId; points: number } | null // placement or milestone
  session: PathSessionDto | null // + id, kind, number, test (below)
  week: PathWeekDto | null // days: + kind
  step:
    | (PathStepDto & {
        themes: { id: string; name: string }[]
        focus: { part: PartKind | null; criterion: Criterion | null }
        rewards: { sessions: number; test: number }
        lastTestId: string | null // the test of the stage before, for the link to its report
      })
    | null
  review: ReviewItemDto[] // first 3
  // goal, levelHint, starter, journey, tight, news, balance: as v1
}

// session.test, only for a session of the kind MINI_TEST
type SessionTestDto = {
  state: TestState
  mockTestId: string | null
  mock: { type: MockTestKind; points: number } | null
}
```

`TestState` gets `RETRY` and loses `FAILED`. `session.test.mock` is set in the last 30 days before the exam (Q1): a full mock test completed after the session opened closes the stage in place of the Mini test.

### 2.8. Encouragement and Reminders (AC55 to AC59)

2.8.1. **On the page.** `encourage.util.ts` returns `'NEAR_MILESTONE' | 'LAST_SESSION' | null`; the DTO gets `encouragement`, the FE writes the sentence. `NEAR_MILESTONE` ends when the average reaches the milestone, because the test is open then. It uses the number that the page shows, `stageScore` or else `practice`, so both are always equal.

2.8.2. **Why a job.** Sync runs only when the learner opens the app, so it cannot reach someone who stays away. A job of BullMQ runs every hour, on the pattern of `staff-alert`: `learning-path/jobs/path-reminder.producer.ts` and `.consumer.ts`, with its own queue. It is the only background work of the path; progress still needs no job.

2.8.3. **Steps.** Find the paths with reminders on, this hour, and `reminder.stopped` false, in pages. For each: read the time of the last answer; stop when it is from today; `sync`; `pickReminder` (pure, `reminder.util.ts`) gives one reminder or nothing; `NotificationService.notifyUser` with the key `path-reminder:{userId}:{date}`. The key makes a second run of the same day harmless. An error of one learner is logged and does not stop the others. A learner who is away gets no new weeks: after the second reminder the job does not read their path any more.

2.8.4. **Data.** `LearningPath.reminder`: `{ isOn, hour, breakReminders: 0 | 1 | 2, stopped }`, default `{ true, 19, 0, false }`, index `{ 'reminder.isOn': 1, 'reminder.hour': 1 }`. The first sync after a new answer sets `breakReminders` to 0 and `stopped` to false. An old path without the field is given the defaults at its first sync, so people who left before the release are not written to.

2.8.5. **Notification.** New kind `path_reminder` in `notification`, in the enum of its model and in `NOTIFICATION_TARGETS` of the FE (`/learning-path`), which the service worker reads too. `PUT /learning-path/reminder` takes `{ isOn, hour }`; `GET /learning-path/me` returns them.

### 2.9. Credits

2.9.1. The ledger has a unique key on learner, kind of entry and `refId`. So the two rewards of a stage need two ids: `step.id` and `step.testRewardId`. The id of the test cannot be used, because a milestone test may already have its own reward under it.

2.9.2. A paid milestone test is charged in the transaction that creates it, with the price of the full mock test. It is never refunded, because it can never be lost: a failed answer is recorded again, and an expired or silent test leaves `paidTryLeft`.

2.9.3. `acceptedPoints` is the price the learner saw. When the price has changed, or a free test has become a paid one, nothing is charged and the page loads again.

## 3. Frontend Changes [FE]

### 3.1. Learning Path

Chain: `learning-path.type.ts` → `learning-path.api.ts` → `learning-path.query.ts`; new mutation `useFinishSession`; new queries `useReviewList`, `useStageReport` (also behind the page `/learning-path/report/:testId`, which the link "Xem báo cáo chặng" on the road opens); `useStartLevelTestMutation` takes `{ kind, acceptedPoints }`. `useCompleteTaskMutation` and `finish-words-button.tsx` are removed.

| Part                                                  | Change                                                                                                                                                                                                                                                                 |
| :---------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `learning-path-view.tsx`, `step-road.tsx`, `road.tsx` | "Chặng 2, đang tới mốc 5.5", the themes, one sentence about the focus (AC25), Mini test as the last stop, icon of a review stop (AC42)                                                                                                                                 |
| `session-card.tsx`                                    | By `session.kind`: questions with their price; review; Mini test                                                                                                                                                                                                       |
| New `review-session.tsx`                              | The 3 or 4 suggested questions with "Luyện lại", old and new score and ✓ when spoken, "Xong buổi ôn". An empty list invites to rest                                                                                                                                    |
| New `review-card.tsx`, page `/learning-path/review`   | "Nên ôn": 3 questions with score and one thing to improve, "Xem tất cả". No total and no red (AC52)                                                                                                                                                                    |
| New `mini-test-card.tsx`                              | "Làm Mini test", +10 credit. No button to skip it (AC23). In the last 30 days the mock test is the main button (Q1)                                                                                                                                                    |
| `level-test-result.tsx`                               | Split by kind. Mini test: the report (practice next to test for each part, what grew, what is still weak, the next stage). Milestone not passed: band, weakest part, what is missing, "Học tiếp" as the main button, the paid test with its price as the second (AC29) |
| `goal-card.tsx`, `goal-dialog.tsx`                    | Learning band, measured band when it differs, "Điểm chặng vừa rồi" or before the first stage ends "Điểm luyện trung bình", the next milestone and how much is missing until its test (AC36). Band choices start at the measured band (AC34)                            |
| Survey and `goal-dialog.tsx`                          | One shared notice for a target that does not fit, before saving: "Đặt mục tiêu X" (main), change the pace, keep the target; the text of AC38 when no half band fits; the note for 6 or 7 days with 45 minutes (AC50); no credits per week                              |
| `path-news.tsx`                                       | `STEP_DONE` with its points, new `MANY_MISSED` with "Bớt 1 ngày" and "Giữ nguyên" (AC51)                                                                                                                                                                               |
| `task-row.tsx`, diary                                 | Old `VOCAB` and `REDO` tasks stay readable                                                                                                                                                                                                                             |

**Notes from the implementation of part 6:**

- `reminder` has no field `stopped`: `breakReminders` 2 means the same. It has `testToldInStep` instead, so an open milestone test is told once in a stage and not every day. A paid test is never in a reminder.
- A break counts from the last answer or from the start of the path, whichever is later. A learner who is found after 7 days or more without the first reminder gets only the last one, so two never come on days in a row.
- Any sync within 3 days after an answer sets `breakReminders` to 0. The job itself reads the last answer with or without a score.
- Closed accounts are skipped (`AccountService.findActiveIds`). Saving the setting starts the reminders of a break again.

**Notes from the implementation of part 5:**

- There is no swap (AC48, 2026-12-27). `unitName` of a task is the topic of Part 1 or the cue card of Part 3; it is looked up with `ContentUnitService.findNames` when the path is read, so nothing is stored. The page groups the questions that follow each other by it.
- The preparation of Part 2 on the practice page is a help, so it does not start by itself: the learner presses "Chuẩn bị 1 phút" or speaks at once. When the minute is over, the recording does not start alone, because an answer costs credits here.

**Notes from the implementation of part 4:**

- `fits` and `reachableBand` count from today, with the rule of the path page (`tightness` in `milestone.util.ts`). A milestone in progress keeps its start on the path page, so after saving the figure there can be a little better. Without a known band both are `null`, and the survey says nothing.
- The survey and the goal form share `schedule-notes.tsx`. The button for the pace names the next pace that gets further, and is left out when none does. "Giữ mục tiêu" only closes the note.
- "Bớt 1 ngày" opens the goal form without the last study day, so the learner sees which day goes and can pick another one. Nothing changes until it is saved. The question is asked only about the stage that ended last.

**Encouragement and reminders:** one line above the road (`path-encouragement.tsx`), and `path-reminder-setting.tsx` on the notification page next to `push-setting.tsx`: a switch and an hour. When push is off it says that reminders then only appear in the bell.

### 3.2. Practice

- `question-practice.tsx`: when the question has a scored answer, one line above the recorder: last score, what to improve, link to that answer; then up to 5 suggested words (AC52). For every question, not only from the path.
- `answer-page.tsx`: already compares with the answer before. `path-next-step.tsx` leads back to the review session or to the next question. New `repeat-hint.tsx` above these buttons, only for a question opened from a session of the path (AC16): below the learning band one thing to improve and "Nói lại" with its price (`task.points`); at or above it one line of praise. The rule is `repeatHintOf(answer, path)` in `learning-path.util.ts`: the first limitation of `step.focus.criterion`, else of the lowest criterion that has one, else the sentence for that criterion. Everything it needs is already loaded, so the backend sends nothing for it. `RepeatCard` on the path page goes.
- `session-card.tsx` calls a session of 45 minutes "tối đa 45 phút".
- Part 2: 1 minute to prepare and a note, with "Nói luôn" to skip it (Q3). It uses the countdown and the note field of `question-round.tsx`, moved to shared components. The note stays in the browser.
- `mock-test-room.tsx`, `test-end.tsx`: status `RETRY`, "Thu lại 1 câu"; the room goes straight to that question. Minutes: 7 for placement and Mini test, 14 for the milestone test.

### 3.3. Administration

- New page `admin/themes`: list with order, counts by part and difficulty and a warning when it is not enough; create, rename, hide, move up and down; a line with the number of topics and cue cards without a theme that opens the filtered list. Uses the shared admin table.
- Topic and question forms get the field "Chủ đề lớn", the lists its column and filter, the forecast import its optional field.

## 4. Data Flow: a Finished Mini Test

1. The last answer is scored; `practice` marks the test `COMPLETED`, as today.
2. The result page asks for `GET /learning-path/report/:testId`, which runs sync.
3. Sync reads the path, the week, the latest answers before the test and the answers of the test.
4. Rules: silent or not, stage scores, focus, split, plan, themes, first session of the next stage.
5. One transaction, only when `revision` is unchanged: path, week or weeks, `LearningStage`, credits.
6. The page shows the report. The path page shows the next stage, and the milestone test when 2.4.8 offers it.

## 5. Error Handling and Edge Cases

| Case                                                         | Behaviour                                                                                                      |
| :----------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| Two tabs start a test, finish a session or end a stage       | One wins by `revision`; the other reads again and finds nothing to do. One test, one charge, one reward (AC45) |
| An answer is still being scored when the week ends           | The session moves to the new week with its `builtAt`, so the answer still counts                               |
| An answer without words                                      | Scored and charged as today; it closes no task and changes no score                                            |
| A question of the open session is hidden or removed          | It is replaced when it was not answered, as in v1                                                              |
| The quarter changes during a stage                           | The open session keeps its questions; the next one uses the new forecast with the same themes                  |
| A theme is hidden during a stage                             | The stage goes on with it                                                                                      |
| No forecast is published                                     | As in v1: the page shows no session, nothing is lost                                                           |
| The placement test is completed during a stage               | Level and measured band change; the stage keeps its plan                                                       |
| The Mini test is open when a milestone test is completed     | The milestone test closes the stage test; the Mini test is dropped, its answers stay as practice               |
| The band changes by the learner during a stage               | The plan stays; the next session that opens uses the new difficulty and number of questions                    |
| A cue card has fewer Part 3 questions than the session needs | The other cards of the stage fill it up, then a new card of the theme (AC13)                                   |
| More Part 3 sessions than cue cards (from band 7.0)          | The later one takes what is left of the card spoken last                                                       |
| The Mini test has too few words again and again              | It stays open and free; the stage does not end without it                                                      |
| No question is due on a review day                           | Questions of the stage not spoken for longest, or rest (AC53)                                                  |
| Several answers to one question on one day                   | One day for the interval of 2.4.7                                                                              |
| Exam date passed, target reached                             | As in v1: paused; maintenance goes on with stages and Mini tests                                               |
| The reminder job runs twice, or the server restarts          | One notification a day by its key                                                                              |
| The job was down at the chosen hour                          | No reminder that day; it is not sent late                                                                      |

## 6. Migration and Release

6.1. **Paths.** No script. A `step` without `plan` marks a v1 path, and the first sync converts it (AC43): the finished places become `MIXED`, the others get the equal split without themes, reviews and Mini test, and the stage pays its 20 credits at the end. An open session with an answer stays, without its `VOCAB` and `REDO` tasks; one without an answer is chosen again. `measuredBand` comes from the completed tests that were not silent. `waitFrom` becomes `triedInStep` = this stage.

6.1.1. **Amendment (AC60).** No field, enum value or index changes. A stage with a plan keeps it: a Part 2 session that was opened with Part 3 questions keeps them. A stage finished without a Mini test has no report, so it opens no milestone test.

6.2. A learner whose band is already below a measured one keeps it until they change it. The next change must respect the limit.

6.3. **Order of release.** BE and FE together: the old FE cannot show a review or Mini test session. Before that: seed (themes and permissions), then `assign-themes.ts`, both by the owner. Without them the path works, without themes.

6.4. **Going back.** The old BE cannot read a converted path correctly. A backup of `learning_paths` and `learning_weeks` right before the release is needed.

6.5. **Before release:** check which scoring providers production uses (requirements, section 8), and how the Android app handles the new status and the removed route.

## 7. Tests (AC46)

| Level            | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| :--------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit [BE]        | Every plan of `schedules.md`; each pair of weakest and strongest part at each pace; bands 4.5, 5.0, 6.5 and 7.0; a gap just below and at 0.5; score with too few questions; themes too small, none, last round; Part 1 finishing a topic, Part 3 following the newest card, a card with one Part 3 question; due days after one, two and three days and after several answers on one day, nothing from an earlier stage; offers of the milestone test by stage score, kept after a weaker stage, paid and free again |
| Integration [BE] | A whole stage, missed week, week without a visit, changed pace and band, hidden question, Mini test that cannot be skipped, silent, failed and recorded again with a **new transcript**, paid try, 24 hours, two requests at once, conversion of a v1 path, theme routes and rights                                                                                                                                                                                                                                  |
| FE               | Session card by kind, review, report, milestone not passed, notice of an unreachable target, price confirmation, room in `RETRY`                                                                                                                                                                                                                                                                                                                                                                                     |

`GET /learning-path/me` gets one more aggregation, and with the amendment one read of the answers of the stage. It is measured with 500 answered questions before release; the goal is not slower than v1 by more than 50 ms.

## 8. Documents to Update (AC47)

BE: `01-introduction/02-requirements.md`, `03-architecture/06-data-dictionary.md`, `04-business-logic/01-ai-scoring.md` (status `RETRY`), `04-business-logic/02-payment-and-credit.md`, `08-integration-contracts/03-endpoint-index.md`, `03-architecture/01-security-and-rbac.md` (`THEME:*`), `layout-and-index.md`, notes in the v1 spec. FE: its index and the screens of the path.

## 9. Delivery

Each part is a branch that can be reviewed alone. The parts 2 to 4 go live together. Tests (AC46) and documents (AC47) belong to every part.

| Part | Content                                                          | AC                                       |
| :--- | :--------------------------------------------------------------- | :--------------------------------------- |
| 1    | Themes, admin pages, seed, script, proposal for the Q3 content   | AC1 to AC3                               |
| 2    | Stage plan, themes, sessions, scores, "Nên ôn", conversion of v1 | AC4 to AC21, AC42 to AC45, AC52, AC53    |
| 3    | Mini test, report, milestone test, `RETRY`, bands, rewards       | AC22 to AC36, AC41, AC49, AC54, AC55, Q1 |
| 4    | Goal and exam date, notices                                      | AC37 to AC40, AC50, AC51                 |
| 5    | 1-minute preparation for Part 2. Can follow later                | Q3                                       |
| 6    | Reminders: job, setting, notification. After part 4              | AC56 to AC59                             |

## 10. Amendment of 2026-12-27: Changes in the Code

The changes are part 7: the branch `feat/path-rules` in both repos, on top of `feat/path-reminders`.

| Where                                                                                                                                                          | Change                                                                                                                                                             | AC                     |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------- |
| [BE] `learning-path.constants.ts`                                                                                                                              | The constants of 2.4.1 and `REVIEW_INTERVALS`. Removed: `WEEKS_PER_STEP`, `NEW_SESSIONS_PER_WEEK`, `REVIEW_PLACES`, `SPLIT_LEVELS`, `SPLIT_MOVES`, `SESSION_SIZES` | AC7, AC8, AC12         |
| [BE] `rules/split.util.ts`, `plan.util.ts`, `stage.util.ts`                                                                                                    | Sessions from time, one move from 7.0, reviews by formula                                                                                                          | AC7 to AC9             |
| [BE] `rules/difficulty.util.ts`                                                                                                                                | Reads `BAND_RANGES`                                                                                                                                                | AC14                   |
| [BE] `rules/theme.util.ts`                                                                                                                                     | `stageNeeds` without Part 3 questions of Part 2 sessions; `creditsPerWeek` = credits of a stage x study days / sessions of the stage                               | AC5, AC12              |
| [BE] `rules/week.util.ts`                                                                                                                                      | No weekly limit                                                                                                                                                    | AC7                    |
| [BE] `rules/content-choice.util.ts`                                                                                                                            | Order of 2.4.4                                                                                                                                                     | AC13                   |
| [BE] `rules/review.util.ts`, `path-review.service.ts`                                                                                                          | Spaced repetition inside the stage. `suggestRepeat` and `repeatOfToday` go                                                                                         | AC16, AC52, AC53       |
| [BE] `rules/milestone.util.ts`, `score.util.ts`, `level-test.util.ts`, `reminder.util.ts`, `encourage.util.ts`, `path-sync.service.ts`, `path-test.service.ts` | Offer by stage score                                                                                                                                               | AC27, AC28, AC55       |
| [BE] `learning-path.service.ts`, `learning-path.mapper.ts`, `learning-path.dto.ts`                                                                             | `409` for the Mini test, `stageScore`, no `repeat`                                                                                                                 | AC36, AC49             |
| [BE] `content/theme/theme.constants.ts`                                                                                                                        | `DEFAULT_STAGE_NEEDS` 8 / 3 / 6                                                                                                                                    | AC3                    |
| [FE] `features/learning-path`                                                                                                                                  | Mini test card, goal card, encouragement, stage and milestone texts, types and fixtures                                                                            | AC23, AC36, AC49, AC55 |
| [FE] `features/practice/components/answer`                                                                                                                     | `repeat-hint.tsx`                                                                                                                                                  | AC16                   |

**Alternatives considered:**

| Alternative                                              | Why it was rejected                                                                                                                             |
| :------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------- |
| Store the score of a stage and the due day of a question | Both can be computed from what is stored; the owner wants no change of the schema                                                               |
| SM-2, the algorithm of Anki                              | It needs a grade of the learner for each repeat and a stored state for each question, and pays off over months. A stage takes two to five weeks |
| Offer the test by the newest stage only                  | An offer would disappear when the learner goes on and has one weaker stage                                                                      |
| A field of the backend for the hint after an answer      | The page already has the answer, the learning band and the weak criterion                                                                       |
