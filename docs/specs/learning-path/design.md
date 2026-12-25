# Learning Path: Design (Backend and Frontend)

> Implements [requirements.md](./requirements.md). Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**).
> Status: **Approved** (step 2, 2026-12-23). Amended on 2026-12-24 for the approved screen designs: 2.4.8, 2.9, 3. Tasks: [tasks.md](./tasks.md).
> **Partly replaced by [learning-path-v2](../learning-path-v2/design.md)** (2026-12-25): stages with themes, the Mini test, review sessions, paid milestone tests, the measured band and the check of the exam date. Where the two differ, the second version counts; the parts that it does not name are still valid.

---

## 1. Overview

### 1.1. Approach

A new module `learning-path` stores the plan of a learner: study days, pace, level, milestones and weeks. It owns no question, no score and no credit: it reads them through the services of `content`, `practice`, `account` and `billing`, and no other module imports it. Practice outside the path stays as it is.

All progress goes through one operation, **sync**. It loads the path and the latest scored answers, computes the next state with pure functions, and saves it only when something changed. `GET /learning-path/me` runs it, and every change of the goal goes through it too. So a task is done, a week is closed, a reward is paid and a test is opened when the learner next opens the page, without a job, an event or a cron.

### 1.2. Alternatives Considered

| Alternative                                                                                | Why it was rejected                                                                                                                                                                                 |
| :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `practice` tells the module when an answer is scored (a listener, as `AssessmentListener`) | A lost event leaves the path wrong, so a repair on read is needed anyway. With the repair, the listener adds nothing the learner can see                                                            |
| A nightly job that closes weeks and builds new ones                                        | Builds weeks for people who left, and still needs the read path for today's progress                                                                                                                |
| An LLM writes the path                                                                     | Not repeatable, costs money, cannot be tested by rule (requirements 2.2.2)                                                                                                                          |
| Random queries with a difficulty filter, as the mock test uses                             | Every rule (unpracticed first, nearest difficulty, same topic) becomes one more query. One read of the catalog of the active forecast (at most a few hundred questions) lets a pure function choose |
| Own collections for sessions and tasks                                                     | A week has at most 7 sessions, always read and written together. Inside the week they need no join and no extra transaction                                                                         |
| A separate collection, or a kind `LEARNING_PATH`, for answers of the path                  | The same answer can be free practice and a task of the week. The week stores the `attemptId`, so one history of a question shows all answers                                                        |
| A flag `isLevelTest` on `Attempt`                                                          | It must be read together with `mockTestId` to know what an answer is, and the next kind would need another flag. An enum says it in one field                                                       |
| A `CueCard` collection                                                                     | Requirements 2.2.5                                                                                                                                                                                  |

**Consequence to accept:** `GET /learning-path/me` can write. It is idempotent: repeating it changes nothing (section 6).

## 2. Backend Changes [BE]

### 2.1. Module Layout

New folder `src/modules/learning-path/`, registered in `src/main/container.ts` (`registerLearningPathModule`) and mounted in `src/main/routes.ts` as `/learning-path`.

| File                                                                                 | Content                                                                                                                     |
| :----------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `learning-path.constants.ts`                                                         | `PACE`, `PATH_PHASE`, `LEVEL_SOURCE`, `TASK_TYPE`, `WEEK_KIND`, the hours table, the reward points (20, 50), limits, tokens |
| `learning-path.model.ts`, `learning-week.model.ts`                                   | The two collections of 2.2                                                                                                  |
| `learning-path.repository(.interface).ts`, `learning-week.repository(.interface).ts` | Reads, and `saveIfCurrent(id, revision, update)` (section 6)                                                                |
| `rules/day.util.ts`                                                                  | Days as `YYYY-MM-DD`: adding, study days, start of a week (AC24)                                                            |
| `rules/milestone.util.ts`                                                            | Hours, planned weeks, wait, opening of a test, tight exam (AC13, AC14, AC25, AC39 to AC41)                                  |
| `rules/focus.util.ts`                                                                | Focus criterion and part (AC16), suggestion of AC49                                                                         |
| `rules/recipe.util.ts`                                                               | Tasks of a block and prices (AC17, AC47)                                                                                    |
| `rules/content-choice.util.ts`                                                       | Which topic or cue card comes next (AC18)                                                                                   |
| `rules/week.util.ts`                                                                 | Sessions of a week, budget, exam month, starter week, hidden or removed questions (AC16 to AC20, AC37)                      |
| `rules/progress.util.ts`                                                             | Match answers to tasks, finished sessions, steps (AC22, AC23, AC46)                                                         |
| `rules/level-test.util.ts`                                                           | Result of a test, level sample, which test is open (AC7, AC9, AC10, AC37)                                                   |
| `rules/goal.util.ts`                                                                 | What stays and what is built again after a change (AC26)                                                                    |
| `rules/road.util.ts`                                                                 | Stops of the road with their days (AC21)                                                                                    |
| `week-planner.service.ts`                                                            | Reads the content and builds the week of today                                                                              |
| `path-sync.service.ts`                                                               | `sync(userId, request?)`: load, apply the rules, save (2.3)                                                                 |
| `learning-path.service.ts`                                                           | `getMine`, `saveGoal`, `startTest`, `completeTask`, `getPaceOptions`, `getWeeks`                                            |
| `path-progress.service.ts`                                                           | Figures of AC30                                                                                                             |
| controller, route, validation, DTO, mapper, DI                                       | As in the other modules                                                                                                     |

The files in `rules/` are pure: they receive the date and a random function, and import no service. They hold every number of the requirements and are tested without a database.

### 2.2. Data Model

**`LearningPath`**: one per account, kept for the life of the account.

| Field                                                      | Meaning                                                                                                                                                                                               |
| :--------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`                                                   | Unique index                                                                                                                                                                                          |
| `studyDays`, `pace`                                        | Weekdays 1 to 7 (3 to 7 values), `LIGHT` / `NORMAL` / `FAST`                                                                                                                                          |
| `phase`                                                    | `STARTER` (level unknown), `ACTIVE`, `COMPLETED` (target reached)                                                                                                                                     |
| `builtFor`                                                 | `{ targetBand, examDate }` of the last build. A difference with the account means that they were changed through `PUT /account/me` (AC26)                                                             |
| `level`                                                    | `{ overall, average, fluency, pronunciation, lexical, grammar, source, at }`, `source` = `ENTERED` / `PLACEMENT` / `SAMPLE` / `MILESTONE`. For `ENTERED` only `overall` is known. `null` in `STARTER` |
| `startDate`                                                | First day of the path, `YYYY-MM-DD` in Vietnam time. Weeks are counted from it                                                                                                                        |
| `milestones[]`                                             | `{ band, weeks, passedAt }`, one per 0.5 band. Its state and whether it fits before the exam are computed on read                                                                                     |
| `current`                                                  | `{ band, isMaintenance, startedAt, waitFrom, minutesDone, sessionsDone }`. `waitFrom` is the day of the last lower result, else `null`                                                                |
| `step`                                                     | `{ id, number, sessionsPlanned, sessionsDone }`                                                                                                                                                       |
| `activeTestId`, `lastTest`, `placementDone`, `silentTests` | The open level test; `{ id, kind, outcome: COUNTED / FAILED / SILENT, at }` of the last one; the limits of AC7                                                                                        |
| `rewardedBands[]`                                          | Band values already paid (AC43)                                                                                                                                                                       |
| `news[]`                                                   | Last 10 of `{ key, type: STEP_DONE / MILESTONE_PASSED, points, at, passed }` for the messages of AC45. `passed` = `{ from, to, weeks, sessions, criterion }`, only for a milestone                    |
| `revision`                                                 | Number, raised by every save (section 6)                                                                                                                                                              |

**`LearningWeek`**: one per learner and week. Old weeks are never deleted: they are the history of AC50.

| Field                         | Meaning                                                                                                                                                                |
| :---------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `userId`, `startDate`, `kind` | Unique together. `kind` (`STARTER` / `PATH`) is part of the key because a starter week and the real path often begin on the same day                                   |
| `band`, `focus`               | Milestone band; `{ criterion, part, average }` or `null`                                                                                                               |
| `sessions[]`                  | `{ order, date, minutes, builtAt, doneAt, tasks[] }`, at most 7. An answer counts only when it was submitted after `builtAt`                                           |
| `tasks[]`                     | `{ id, type, part, unitId, questionId, forecastQuestionId, forecastSlug, content, wordCount, mockType, attemptId, mockTestId, result, doneAt }`, at most 9 per session |

Prices are not stored: the response adds the current price, which is what the wallet charges.

### 2.3. Sync

Order of the steps. Each one works on the state left by the one before.

1. **Load** the path, the current week, the goal and balance of the account, the last 10 scored answers, and the scored answers since the week was built (since 30 days in `STARTER`).
2. **Test result.** When `activeTestId` is completed:
   - Placement: at least half of the answers without words → `SILENT`, nothing else changes (AC10). Otherwise its result becomes the level and step 6 builds the path from it.
   - Milestone: `overall` above the level (at or above the band) → level, reward (2.6), next milestone. Not above → same milestone, `waitFrom` = day of the test, `minutesDone` = 0 (AC41). A test without words does not count and can be taken again, until there were 3 of them; from then on it counts as a lower result.
   - Failed by the system → `FAILED`, a new test can start (AC9).
3. **Tasks.** For each question of the week, its scored answers submitted since the week was built are given in time order to its `ANSWER` and `REDO` tasks. A completed mock test of the right type does the `MOCK` task. A session is done when all its tasks are; it adds its minutes to the milestone and one session to the step.
4. **Step.** Finished → 20 credits and a new step (AC46).
5. **Level sample.** In `STARTER`, the newest 3 Part 1, 1 Part 2 and 1 Part 3 answers of the last 30 days → level from `aggregateResult` (AC37).
6. **Change.** A new band, target, exam date, study days or pace, from the request, from the profile (`builtFor`), or a level found in steps 2 and 5 → the path is built again by 2.4.7.
7. **New week.** The 7 days of the week are over → a week that contains today is built. Weeks in between are skipped (AC24). Not built while the exam date is in the past.
8. **Save** in one transaction, only when something changed.

`PAUSED` is not stored: it is the case "exam date in the past". The suggestion of AC49 is computed on read and not stored.

### 2.4. Rules in Detail

2.4.1. **Milestone (AC13, AC25, AC39, AC41).**

- `weeks = max(4, ceil(hours x 60 / (studyDays x minutes)))`, hours = 15 (start ≤ 5.0), 17 (≤ 6.5), 30 (above).
- `wait = max(4, ceil(weeks / 2))` weeks.
- The test opens by date at the start of the last planned week (`startedAt + weeks - 1`), or at `waitFrom + wait` after a lower result.
- It also needs `minutesDone ≥ ceil(period x studyDays / 2) x minutes`, where the period is `weeks`, or `wait` after a lower result.
- It opens early when the last 10 scored answers all belong to the milestone, are later than the last test that counted, average at least its band, and 4 weeks have passed since that test or the start of the path.
- Nothing of this is stored except `startedAt`, `waitFrom` and `minutesDone`, so a new pace needs no correction of stored dates.

2.4.2. **Blocks (AC16, AC17).** A week has `studyDays x blocks of the pace` blocks. Their parts go round 1, 2, 3, starting at the focus part, so every week trains the three parts and the focus part comes first and gets any extra block.

| Part | Focus on fluency, grammar, pronunciation, or unknown | Focus on vocabulary                                               | Price (seed) |
| :--- | :--------------------------------------------------- | :---------------------------------------------------------------- | :----------- |
| 1    | `ANSWER`, `REDO`, `VOCAB` of one question            | `VOCAB`, `ANSWER`, then `ANSWER` another question of the topic    | 10           |
| 2    | `ANSWER`, `VOCAB` of the cue card                    | `VOCAB`, `ANSWER`                                                 | 20           |
| 3    | `ANSWER`, `REDO`, `VOCAB` of one question            | `VOCAB`, `ANSWER`, then `ANSWER` another question of the cue card | 20           |

A question without words gets no `VOCAB` task. With no scored answer yet the focus is `null` and the week starts at Part 1 (AC48). The 15 minutes of a block are an estimate (speaking, waiting for the score, reading the result, words), to be checked with real use.

| Credits per week (seed prices, start at Part 1) | 3 days | 4 days | 5 days | 6 days | 7 days |
| :---------------------------------------------- | :----- | :----- | :----- | :----- | :----- |
| `LIGHT`                                         | 50     | 60     | 80     | 100    | 110    |
| `NORMAL`                                        | 100    | 130    | 160    | 200    | 230    |
| `FAST`                                          | 150    | 200    | 250    | 300    | 350    |

2.4.3. **Choice of a question (AC18).** Units of the active forecast are taken in this order: not practiced and in the difficulty of the level; not practiced and in the nearest difficulty; practiced, oldest first. Random inside a group. A unit is used once per week.

2.4.4. **First week of the real path (AC20).** While its price is above the balance: remove `REDO` tasks from the last block backwards; then turn Part 2 and Part 3 blocks into one Part 1 `ANSWER`, from the last backwards; then remove extra blocks, keeping one per session. A new learner with 100 credits, 3 days and `NORMAL` keeps the full week. After a starter week about 55 credits are left, so the week is shortened to that.

2.4.5. **Last 30 days before the exam (AC19).** Difficulty is ignored, only the "not practiced" order counts, and the last block of the week becomes one `MOCK` of the focus part. That week costs more: a mock test is 40, 20 or 50 credits at the seed prices.

2.4.6. **Starter week (AC37).** The missing answers of the level sample, in the order Part 1, 1, 1, 2, 3, spread over at most one session per study day, with `MEDIUM` content.

2.4.7. **Change of the goal (AC26).** The path is built again from `level.overall`, which only step 2, step 5 or the learner can change.

| Part of the state             | Rule                                                                                                                                       |
| :---------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| `milestones`                  | Passed ones stay. The others are listed again from the level to the target                                                                 |
| `current`                     | Same first milestone as before → `startedAt`, `waitFrom` and `minutesDone` stay. Another one → a new milestone starts today with 0 minutes |
| `step`                        | `sessionsDone` stays, `sessionsPlanned` becomes 2 x study days. When it is already reached, the step is finished                           |
| Sessions of this week         | With a finished task → stay as they are. The others are built again: study days minus the sessions that stay                               |
| Weeks before, scores, rewards | Never changed                                                                                                                              |

2.4.8. **Road and options (AC21, AC47).**

- A stop of the road is `{ number, state, date }` for each session of the step: `DONE` for the finished ones, `NEXT` for today's session, `LATER` for the others. The date of a `LATER` stop is the next free study day: first the open sessions of this week, then the study days of the weeks after.
- `pace-options` answers, for each pace and each number of study days, the credits of a normal week (the recipe of 2.4.2 at the current prices), the weeks of the first milestone and the weeks to the target. `from` and `target` are optional; without `from` the first band of the table (5.0 and below) is used.

### 2.5. `practice`

2.5.1. **Level test type.** `LEVEL_TEST_TYPE = { PLACEMENT: 'placement', MILESTONE: 'milestone' }`, next to `MOCK_TEST_TYPE` and not inside it. The model accepts both. `POST /mock-test` and the mock test statistics read only `MOCK_TEST_TYPE`, so a free test cannot be created there and is not counted there (AC35).
2.5.2. **`LevelTestService`** (`mock-test/level-test.service.ts`): `draft(userId, kind, avoidUnitIds)` picks from the catalog (2.8.3), `create(draft)` saves the test without a charge, and `getById` returns a DTO. They are two calls because `draft` reads in parallel, which a MongoDB transaction does not allow. Room, scoring, resume and reconcile are the existing ones.
2.5.3. **`MockTestService`**: `getList` and `getActiveSession` filter on `MOCK_TEST_TYPE`, so the mock test page does not offer a level test.
2.5.4. **`RefundService.failMockTestAttempt`**: for a level test it marks the failure but calls no `walletService.refund`, sets no `refundedAt` and sends no "refunded" notification (AC9). The learner gets `level_test_failed` instead, which says that the test can be taken again.
2.5.5. **`aggregateResult`** also returns `average`, the overall before rounding, stored in `result.average` (default `null`). The half-band range of AC11 is the one that contains it.
2.5.6. **`LearnerResultService`** (`learner-result.service.ts`): `listScored(userId, { since, limit, withWords })`, `listCompletedMockTests(userId, since)`, `getPracticedUnits(userId)` (unit and last day). A scored answer has the four criteria, the part and `isWordless` (empty transcript). Answers without words are left out of every average.
2.5.7. **Kind of an answer.** `ATTEMPT_KIND = { PRACTICE, MOCK_TEST, LEVEL_TEST }`, field `Attempt.kind`, required, set by `AttemptService.submit` from the test type and never read from the request. The name `type` is avoided because `AttemptType` is already the type of the whole document. `countByDay` groups by it. Level tests stay in active learners and in the averages of the content, because they are real answers.
2.5.8. New `practice/public.ts` with the two services, `aggregateResult`, `LEVEL_TEST_TYPE`, `MOCK_TEST_TYPE` and the DTO types.

### 2.6. `billing`

- `CREDIT_LOG_REF_TYPE.REWARD = 'reward'`, and two notes in `LEDGER_NOTE` (AC44):

| Reward           | Points | `refId`                  | Key                           |
| :--------------- | :----- | :----------------------- | :---------------------------- |
| Step (AC46)      | 20     | `step._id`               | `credit_log.step_reward`      |
| Milestone (AC43) | 50     | id of the milestone test | `credit_log.milestone_reward` |

- The unique index of the ledger (`userId, refType, refId, type`) refuses a second row.
- One milestone reward per band value: `rewardedBands` receives every band from the old level up to the result, in the same transaction. An entered band and a maintenance milestone pay nothing.
- `public.ts` also exports `PricingService` (`quote`), used for the budget and the pace options.

### 2.7. `account` and `auth`

- `FREE_SIGNUP_BALANCE` becomes 100 (AC42). `AccountService.create` already grants it for both ways of signing up.
- New field `Account.onboardedAt` (default `null`), returned by `GET /account/me`. It tells the web app whether the survey is still open (AC2). The API does not refuse other requests without it, so the Android app keeps working.
- `AccountService.getGoal(userId)` → `{ targetBand, examDate, balance }`; `updateGoal(userId, { targetBand, examDate })` saves both and sets `onboardedAt` the first time. `targetBandSchema` and `examDateSchema` are exported in `public.ts`, so the rules exist once (AC4).
- `AuthService.verifyRegister` returns the tokens of `issueAuthTokens` for the new account; the controller answers with `respondWithAuthTokens`, as `login` does (AC1). When the account is created but the session cannot be, the error is returned and the learner signs in normally.
- Google sign-in needs no change: the web app reads `onboardedAt`.

### 2.8. `content`

2.8.1. `CONTENT_DIFFICULTY` (`EASY`, `MEDIUM`, `HARD`), field `difficulty` on `Topic` and on the Part 2 question, default `MEDIUM` (AC27).
2.8.2. Accepted by create and update of a topic and of a cue card, by the question import (per cue card), by the topic import (one value for the list) and by the forecast import (`part1[]` and `part23[]`), always optional. An import does not change the difficulty of content that already exists. `TOPIC_LIST` and `QUESTION_LIST` get a `difficulty` filter; `MEDIUM` also matches documents without the field (AC28).
2.8.3. `ContentUnitService.getCatalog()` → the active forecast with its units: `{ id, part, name, difficulty, questions: [{ questionId, linkId, part, content, wordCount }] }`, active content only. Used by 2.4.3 and by the level tests. For a level test: one topic with at least 3 questions and one cue card with at least 2 Part 3 questions, `MEDIUM` first.
2.8.4. Learner responses do not contain `difficulty` (AC29).

### 2.9. API

All routes need a signed-in learner; none needs a permission.

| Route                                  | Request                                                                                            | Answer                                                                                                                                                         |
| :------------------------------------- | :------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /learning-path/me`                |                                                                                                    | `LearningPathDto`, after a sync                                                                                                                                |
| `PUT /learning-path/goal`              | `{ targetBand, examDate: 'YYYY-MM-DD' \| null, studyDays: number[], pace, speakingBand?: number }` | `LearningPathDto`. Without `speakingBand` the level does not change                                                                                            |
| `GET /learning-path/pace-options`      | `?from&target` (bands, optional)                                                                   | `[{ pace, minutes, byDays: { '3': { credits, weeks, totalWeeks }, ... '7': {} } }]`; `totalWeeks` is `null` without `target`                                   |
| `POST /learning-path/test`             |                                                                                                    | `{ mockTestId }`. The server decides the kind: an open milestone test first, else the placement test                                                           |
| `PUT /learning-path/task/:id/complete` |                                                                                                    | `LearningPathDto`. `409` when the task is not `VOCAB`                                                                                                          |
| `GET /learning-path/progress`          |                                                                                                    | `ProgressDto`, described below                                                                                                                                 |
| `GET /learning-path/week`              | `?page&limit`                                                                                      | Page of `{ id, kind, number, startDate, endDate, band, focus, sessions: (SessionDto & { state: 'DONE' \| 'STARTED' \| 'MISSED' \| 'OPEN' })[] }`, newest first |

```ts
type LearningPathDto = {
  stage: 'SURVEY' | 'STARTER' | 'ACTIVE' | 'PAUSED' | 'COMPLETED'
  goal: { targetBand: number; examDate: string | null; studyDays: number[]; pace: Pace } | null
  level: {
    overall: number
    source: LevelSource
    from: number | null
    to: number | null
    criteria: Criteria | null
  } | null
  levelHint: { suggested: number } | null
  starter: { parts: { part: 1 | 2 | 3; done: boolean }[] } | null
  test: {
    kind: LevelTestKind
    state: 'AVAILABLE' | 'IN_PROGRESS' | 'SCORING' | 'FAILED' | 'SILENT'
    mockTestId: string | null
  } | null
  session: SessionDto | null // { order, date, minutes, points, tasks: TaskDto[] }
  week: {
    startDate: string
    endDate: string
    sessionsDone: number
    sessionsPlanned: number
    focus: Focus | null
    days: { date: string; state: 'DONE' | 'NEXT' | 'WAITING' }[]
  } | null
  step: {
    number: number
    sessionsDone: number
    sessionsPlanned: number
    reward: number
    stops: { number: number; state: 'DONE' | 'NEXT' | 'LATER'; date: string | null; session: SessionDto | null }[]
  } | null
  journey: {
    milestones: { band: number; weeks: number; state: MilestoneState; reward: number }[]
  } | null
  tight: { reachableBand: number | null } | null
  news: { key: string; type: NewsType; points: number; at: string; passed: PassedDto | null }[]
  balance: number
}
```

`journey.milestones` holds the passed ones and those that fit before the exam, at least the current one (AC14). `tight.reachableBand` is `null` when not even the first one fits. The reward is 0 for a band that was already paid. The strongest and the weakest criterion are read from `criteria` by the web app.

A finished stop of the road carries its `session`, so a press on it shows the results of that day. `TaskDto.scoring` is true while an answer to the question of the task waits for its score: the page then does not offer to answer (and pay) again.

`TaskDto` has the type, part, current price, `done`, the number of words of a `VOCAB` task, the question with the ids the practice page needs, the `attemptId` and the result. A `REDO` also carries the result of its `ANSWER`: the session card shows both. The full comparison of AC31 is in the history tab of the practice page and reads the two newest scored answers to the question, so it also works for the last task of a step and for free practice.

Speech rate and pauses come from a new `AssessmentService.getFluencyMetrics(attemptIds)`, which reads `features.fluency` of the stored analysis (`speechRateWpm`, `pauseRatePerMin`). Answers without them are left out.

`GET /progress` answers `{ tests: [{ id, kind, overall, at }], recent: { answers, criteria } | null, weeks: [{ number, startDate, criteria, speechRateWpm, pausesPerMinute }] }`: the tests that counted, oldest first; the last 10 scored answers with words; the last 12 weeks, counted from the start of the path. A week without data has `null`, never 0. Averages have one decimal.

`GET /week` gives a session the same fields as in `LearningPathDto`, plus `state`. `number` counts from the first week of the path and is `null` for a starter week. A starter week shows only what was done in it, because the real path took the place of the rest; one in which nothing was done is left out.

## 3. Frontend Changes [FE]

### 3.1. Routes

| Route                     | Screen                                                                            |
| :------------------------ | :-------------------------------------------------------------------------------- |
| `/onboarding`             | Survey in 5 screens, then the offer of the placement test with "Later" (AC3, AC5) |
| `/learning-path`          | Main page (AC21), and the starter week (AC38)                                     |
| `/learning-path/progress` | Two tabs: figures of AC30, history of AC50                                        |

All three are added to `src/routes` and to `privatePaths` in `src/proxy.ts`. "Learning path" and "Progress" are the first two entries of the sidebar and of the bottom bar on phones; the frame itself belongs to [learner-redesign](../learner-redesign/design.md), which is built before delivery 2.

### 3.2. New Feature Folder

`src/features/learning-path/`: `learning-path.api.ts`, `.query.ts`, `.type.ts`, `.schema.ts`, `.constants.ts` and `components/`:

- `onboarding/`: `survey-wizard` (progress bar, back, defaults of AC3, one request at the end), one component per screen, `test-offer`.
- `home/`: `road` (stops of the step) and `journey-road` (milestones), which share `road-stop`; `today-session`, `week-card`, `goal-card`, `path-notices` (tight exam, open test, suggested level), `starter-view`.
- `goal-dialog` (the fields of the survey in one form, with the figures of `pace-options`), `level-test-result`, `progress/` (`progress-view` with the tabs, `progress-figures`, `path-diary`).
- `path-news`: shows the news not seen on this device (keys kept in `localStorage`): a message for a step, the full screen `milestone-passed` for a milestone.

The fields (`band-picker`, `day-picker`, `pace-picker`) are shared by the survey and the goal dialog.

### 3.3. Onboarding Gate

`onboarding-gate` is a client component in the locale layout, inside the providers. When the profile is loaded, the learner has no admin permission and `onboardedAt` is `null`, it replaces the page with `/onboarding?returnUrl=<current page>`. It lets `/onboarding`, the auth pages and `/payment` through. `returnUrl` is checked with the existing `getSafeReturnPath`. The same rule serves a new account, an existing learner and a survey left halfway, so no other screen needs to know about it.

### 3.4. Changes to Existing Screens

| Screen                           | Change                                                                                                                                                                                                           |
| :------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verify-otp`                     | After success: load the profile, `setUser`, go to `/onboarding`                                                                                                                                                  |
| `auth/callback`, `login`         | Without `returnUrl`: `/learning-path`, or `/admin` for an account whose group has a permission (AC21). The landing page is for guests: anyone with a session goes to the same place. The gate handles the survey |
| Mock test room                   | Labels for the two new types; the text "free, about 7 minutes" before the start. The room itself is reused                                                                                                       |
| Mock test result                 | For a level test: `level-test-result` on top, no refund text, a free retry when it failed (AC9, AC11)                                                                                                            |
| Practice page                    | `?from=learning-path` shows "Back to today's session"; `?tab=vocabulary` opens the word tab. The history tab shows the two newest scored answers side by side (AC31), above the list                             |
| Profile                          | Target band and exam date leave the form (AC26); done with the redesign of the account page                                                                                                                      |
| Ledger                           | Texts of the two reward keys                                                                                                                                                                                     |
| Admin topics, questions, imports | Difficulty field, column and filter (AC28)                                                                                                                                                                       |

The query `['learning-path']` is refreshed on the existing socket events `ATTEMPT_UPDATED` and `MOCK_TEST_UPDATED`, so a finished task and a reward appear without reloading.

## 4. Main Flow

```mermaid
sequenceDiagram
    actor L as Learner
    participant FE
    participant LP as learning-path
    participant P as practice
    participant B as billing
    L->>FE: verify OTP
    FE->>FE: signed in, gate opens /onboarding
    L->>FE: survey, 5 screens
    FE->>LP: PUT /learning-path/goal
    alt band entered
        LP-->>FE: stage ACTIVE, today's session
    else band unknown, takes the test
        FE->>LP: POST /learning-path/test
        LP->>P: LevelTestService.start (no charge)
        LP-->>FE: mockTestId
        Note over FE,P: existing room, upload, scoring, socket events
        P-->>FE: MOCK_TEST_UPDATED (COMPLETED)
        FE->>LP: GET /learning-path/me
        LP->>P: result of the test
        LP-->>FE: stage ACTIVE, today's session
    else later
        LP-->>FE: stage STARTER, starter week
    end
    loop each session
        L->>P: answers (normal price)
        P-->>FE: ATTEMPT_UPDATED (DONE)
        FE->>LP: GET /learning-path/me
        LP->>P: listScored
        LP->>B: grant, when a step is done
        LP-->>FE: tasks done, step, news
    end
```

## 5. Security and Authorization

5.1. Every read and write is filtered by the `userId` of the session; no route takes a user id. A task of another learner is not found in the week of the caller: `404` (AC32).
5.2. The client never sends a price, a reward, a score or a result. "Task done" is accepted only for `VOCAB`, and every session has a scored task, so a reward always needs scored answers.
5.3. The entered band is the only number the learner can choose freely. It pays nothing by itself. Entering a low band brings at most one milestone reward: the test then sets the real level, and `rewardedBands` holds every band up to it.
5.4. The kind of a level test and of an answer is chosen by the server, and `POST /mock-test` refuses the two new types with `422`.
5.5. `POST /learning-path/test` starts scoring that is free for the learner and paid by the product. The protection is the rule, not a rate limit (`POST /mock-test` has none of its own today): one open test at a time, one completed placement test, at most 3 without words (AC7), and milestone tests only when AC25, AC39 or AC41 opens them. A test that fails by the system can be repeated without a limit.
5.6. The survey gate is a rule of the screen, not of access: it protects nothing.
5.7. The admin changes use the existing `TOPIC:*`, `QUESTION:*` and `FORECAST:*` permissions. No new permission.

## 6. Concurrency and Idempotency

6.1. **One writer.** Every save is `updateOne({ _id, revision }, { ..., $inc: { revision: 1 } })`, first in the transaction. When it matches nothing, another request was faster: the transaction is dropped, and sync reads again and returns the new state. MongoDB may also stop the slower one with a write conflict; the transaction is then retried and finds the new revision. So two parallel requests give one path, one week and one reward (AC12, AC44).
6.2. **First save.** The unique index on `userId` stops a second path; the duplicate key error is handled as in 6.1.
6.3. **Reward.** The balance, the ledger row, the mark on the path (the new step, `rewardedBands`) and the path are one transaction. The ledger index is a second guard.
6.4. **Two starts of a test.** The test is created in the transaction that sets `activeTestId` under 6.1, after its questions were chosen. The slower request returns the test of the faster one.
6.5. **Goal.** The account fields and the path are saved in one transaction, so an error saves nothing (AC4).
6.6. The service calls inside a transaction (`grant`, `updateGoal`, `LevelTestService.create`) join it through `ITransactionRunner`.

## 7. Errors and Edge Cases

| Case                                                             | Behavior                                                                                                                                                  |
| :--------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Survey not answered, `POST /learning-path/test`                  | `409 CONFLICT`                                                                                                                                            |
| No milestone test open, and the placement test not allowed (AC7) | `409 CONFLICT`                                                                                                                                            |
| No active forecast, or not enough questions                      | The goal and the path are kept, `session` is `null` and the page says that content is being prepared. Starting a test answers as the mock test does today |
| A question of the shown session was deactivated                  | Replaced at the next sync by another one of the same part, when it has no finished task                                                                   |
| A new forecast is published                                      | The current week keeps its questions; the next one uses the new forecast                                                                                  |
| Balance too low                                                  | The session is shown with its price and the existing "not enough credits" dialog. The path never blocks                                                   |
| Band entered while a placement test is open                      | The path starts at once. When the learner finishes the test, its result replaces the band                                                                 |
| Target reached                                                   | Stage `COMPLETED`, a higher target is suggested, and the weeks go on as maintenance so there is no dead end                                               |
| Learner away for weeks                                           | One new week. The step and the milestone keep their progress                                                                                              |

## 8. Data Changes

8.1. New collections `learningpaths` and `learningweeks`. New fields: `Topic.difficulty`, `Question.difficulty` (part 2), `Attempt.kind`, `MockTest.result.average`, `Account.onboardedAt`. New enum values: two mock test types, one ledger reason.
8.2. New index on `Attempt`: `{ userId: 1, status: 1, createdAt: -1 }`. The index `{ createdAt, userId, mockTestId, part, status, summary.overall }` gets `kind`, so `countByDay` stays covered.
8.3. **Backfill of `Attempt.kind`.** `src/scripts/backfill-attempt-kind.ts` sets the documents without a kind: no `mockTestId` → `PRACTICE`, else `MOCK_TEST` (no level test exists before this feature). It prints the counts, changes data only with `--apply`, and can run twice. The owner runs it, right after the deployment; it is not needed when the database is wiped and seeded again. Until it runs, old answers are missing from the daily chart and nothing else changes.
8.4. The other fields need no migration: missing values read as `MEDIUM` and `null`.
8.5. Every existing learner sees the survey once at the next visit.
8.6. Until an administrator sets difficulties, everything is `MEDIUM`, and the path works without this distinction. The Q3/2026 forecast has 112 units to label.

## 9. Order of Work and Tests

9.1. The backend goes first. It changes one thing for the current web app: after `verify-register` the browser already has the session cookies, so the redirect to `/login` is sent on to the home page by `proxy.ts`, where the profile may not be loaded until a reload. The FE change of `verify-otp` must therefore ship together with it. In `speprove-testing`, `TC-AUTH-001` (`automation/e2e/register.spec.ts`) expects `/login` after a right OTP, so it fails until it expects the home page, and `/onboarding` from delivery 2; the test of an invalid OTP does not change.
9.2. Three deliveries, each usable alone:

1. Difficulty (BE, admin screens), kind of an answer, sign-in after sign-up, signup gift.
2. Survey, level, placement test, starter week, weekly sessions, reward of the step, main page.
3. Milestone tests with their reward, progress and history.

9.3. **Unit tests** next to each file of `rules/`: every row of the tables of 2.4 and of AC13, AC17 and AC18, with a fixed date and random function.
9.4. **Integration tests** in `tests/integration/learning-path/`: the cases of AC34. In `tests/integration/practice/`: a level test is free, absent from the list and the statistics, and its failure writes no ledger row.
9.5. **FE tests**: the survey with defaults only, the gate, the main page in each stage, the redirects after sign-up and login.
9.6. **Documents** (AC36): requirements, data dictionary, endpoint index, AI scoring, payment and credit, authentication, system overview, test plan, and the index.

## 10. Risks

10.1. **Length of a block.** 15 minutes is an estimate. The recipe is in one file, so it can change without touching the path.
10.2. **Price after the first week.** The signup gift (100 credits) covers one `NORMAL` week of 3 sessions. From the second week it costs about 100 credits (10,000 VND). The survey shows this figure (AC47).
10.3. **Cost of the rewards.** From 5.0 to 5.5 with 3 sessions a week, a learner uses about 1,000 credits and gets back about 250 (`LIGHT`), 150 (`NORMAL`) or 110 (`FAST`). An account that is created and left also keeps its 100 credits. A slower pace gets more back, because a step counts sessions.
10.4. **Free tests cost the product money** (speech, pronunciation, LLM): 6 answers per test.
10.5. **An entered band can be wrong.** The content is then too easy or too hard until AC49 suggests a correction, after 10 answers.
10.6. **AI scores vary between runs.** A learner near the limit may pass or miss a milestone by chance. The early rule uses 10 answers, a missed test never lowers the level, and the text says it is an estimate.
10.7. **Study hours** are an assumption (requirements 2.2.4). They sit in one table and can be corrected with real data.

## 11. Traceability

| Criteria                 | Section                 |
| :----------------------- | :---------------------- |
| AC1 to AC5, AC42         | 2.7, 3.1, 3.3, 3.4      |
| AC6 to AC11              | 2.3, 2.5, 2.8.3, 3.4    |
| AC12 to AC20             | 2.3, 2.4, 6.1           |
| AC21 to AC24, AC26, AC47 | 2.3, 2.4.7, 2.9, 3.2    |
| AC25, AC39 to AC41       | 2.3, 2.4.1              |
| AC27 to AC29             | 2.8, 3.4                |
| AC30, AC31, AC50         | 2.9, 3.1, 3.2           |
| AC32 to AC36             | 2.5.1, 2.5.7, 5, 8.3, 9 |
| AC37, AC38, AC48, AC49   | 2.3, 2.4.6, 2.4.7, 3.2  |
| AC43 to AC46             | 2.3, 2.6, 3.2, 6.3      |
