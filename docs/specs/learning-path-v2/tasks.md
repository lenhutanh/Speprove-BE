# Learning Path v2: Tasks

> Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md). Schedules: [schedules.md](./schedules.md).
> Status: **Step 4: Implementation**, approved by the owner on 2026-12-25. Part 1 is coded and checked (2026-12-25); 2.2 waits for the owner. Part 2 has not started.
> Order: from top to bottom. In each part the backend comes before the frontend that uses it. In each task the failing test comes first; `test` names the file that proves it.

**Branches**, in both repositories, from the current `main`, stacked in this order: `feat/path-themes` (part 1), `feat/path-stages` (part 2), `feat/path-tests` (part 3), `feat/path-goal` (part 4), `feat/path-extras` (part 5), `feat/path-reminders` (part 6). Commits stay local until the owner says otherwise. Parts 2 to 4 are merged and released together (design 6.3).

Short names: `LP` = `src/modules/learning-path`, `T` = `tests/integration` (BE); `lp` = `src/features/learning-path`, `pr` = `src/features/practice` (FE).

---

## Part 1: Themes

### 1. Backend

- [x] 1.1. [BE] `Theme`: `src/modules/content/theme/` with model, repository, service, controller, route, validation, DTO, mapper and DI; create, rename, order, hide; no delete (AC1, AC2, AC4). `test`: `T/content/theme.test.ts`
- [x] 1.2. [BE] `themeId` on `Topic` and the Part 2 question: `topic.model.ts`, `question.model.ts`, create, update, administrator answers, filter `themeId` with `none` (AC1, AC2). `test`: `T/content/topic.test.ts`, `question.test.ts`
- [x] 1.3. [BE] Optional `theme` (slug) in the topic, question and forecast imports; `422` for an unknown slug (AC2). `test`: `T/content/forecast.test.ts` and the files of 1.2
- [x] 1.4. [BE] Theme in the catalog; counts, `isEnough` and content without a theme in `GET /theme`: `content-unit.service.ts`, `forecast-question.repository.ts` (AC3). `test`: `T/content/catalog.test.ts`, `theme.test.ts`
- [x] 1.5. [BE] 20 themes and `THEME:*` permissions in `src/scripts/seed.ts`; names changed by an administrator stay after a second run (AC4). `test`: `T/scripts/seed-themes.test.ts`, in-memory database only
- [x] 1.6. [BE] `src/scripts/assign-themes.ts` and its command in `package.json`: prints only, writes with `--apply`, can run twice (design 2.3.4). `test`: `T/scripts/assign-themes.test.ts`

### 2. Content of Q3

- [x] 2.1. `forecasts/themes-q3-2026.json` (workspace folder): proposed theme and difficulty for the 47 topics and 65 cue cards, and the list of Part 3 questions that do not belong to their cue card (Q2). Check: every item once, every slug exists; report how many themes fill a stage at each of the three levels
- [ ] 2.2. **Owner:** review the file. The wrong Part 3 questions are corrected in the admin pages

### 3. Frontend

- [x] 3.1. [FE] Theme chain in `src/features/question-bank/`: types, schema, api, query (AC2). `test`: `question-bank.query.test.tsx`
- [x] 3.2. [FE] Page `admin/themes`, menu item, `theme-list-view.tsx`, `theme-form-dialog.tsx`: counts, warnings, order, hide (AC2, AC3). `test`: `theme-list-view.test.tsx`, `admin-nav.test.ts`
- [x] 3.3. [FE] Field "Chủ đề lớn" in the topic and question forms, column and filter in both lists, optional field of the forecast import (AC2). `test`: `topic-form-dialog.test.tsx`, `question-form-dialog.test.tsx`, both list tests

### 4. Check of Part 1

- [x] 4.1. Gates of section 15; endpoint index, data dictionary and permissions document (AC47)
- [x] 4.2. `manual`: create, rename, order and hide a theme; set one on a topic and a cue card; filter "no theme"

## Part 2: Stages and Sessions

### 5. Backend: pure rules in `LP/rules/`

- [x] 5.1. `split.util.ts`: three levels, moves, limits, order of the parts (AC8, AC9, AC13). `test`: next to the file, against every row of `schedules.md` and all part scores from 4.0 to 8.0
- [x] 5.2. `plan.util.ts`: review places, Mini test last, at most 5 sessions with new questions in every week (AC7). `test`: next to the file
- [x] 5.3. `score.util.ts`: practice, test, 70/30, part and criterion scores, focus; replaces the pick of `focus.util.ts` (AC10, AC11). `test`: next to the file
- [x] 5.4. `theme.util.ts`: next themes, at most 3, rounds, needs of a stage; equals the numbers of `content` (AC4, AC5). `test`: next to the file
- [x] 5.5. `content-choice.util.ts`: questions instead of units, for the three kinds of session (AC12 to AC14, Q1). `test`: next to the file
- [x] 5.6. `review.util.ts`: list, order, not from today (AC52). `test`: next to the file

### 6. Backend: services

- [x] 6.1. `practice`: `listLatestAnswers(userId, { before? })` and `listByTest` in `learner-result.service.ts`, `attempt.repository.ts` (design 2.5.3). `test`: `T/practice/learner-result.test.ts`
- [x] 6.2. `content`: `findPracticeLinks`; `assessment`: `findLimitations` (AC52). `test`: `T/content/catalog.test.ts`, `T/practice/learner-result.test.ts`
- [x] 6.3. `learning-path.model.ts`, `learning-week.model.ts`, new `learning-stage.model.ts` with repository (design 2.2). `test`: `T/learning-path/persistence.test.ts`
- [x] 6.4. `rules/stage.util.ts`: level, split, plan and themes of a new stage, and the end of one (AC4 to AC11, AC20). `test`: next to the file, `T/learning-path/stage.test.ts`
- [x] 6.5. `week-planner.service.ts`, `progress.util.ts`, `week.util.ts`: open a session, match answers, open the next one, new week, moved sessions, missed days, hidden question (AC13 to AC19, AC21, AC30, AC44). `test`: `T/learning-path/sync.test.ts`
- [x] 6.6. `path-sync.service.ts`: end of a stage, `learning_stages`, reward with its own ledger ids, two requests at once (AC24, AC41, AC45). Until part 3 the Mini test can only be skipped. `test`: `T/learning-path/stage.test.ts`, `T/billing/wallet.test.ts`
- [x] 6.7. Conversion of a v1 path at the first sync (AC43, design 6.1). `test`: `T/learning-path/conversion.test.ts`, with documents as v1 writes them
- [x] 6.8. DTO, mapper, routes `session/:id/finish` and `review`; `task/:id/complete` removed; diary still reads old weeks (AC16, AC17, AC42, AC43, AC49, AC52, AC53). `test`: `T/learning-path/api.test.ts`, `history.test.ts`

### 7. Frontend

- [x] 7.1. [FE] Types, api and queries for the new answer; `finish-words-button.tsx` and its mutation removed (AC17). `test`: `learning-path.query.test.tsx`
- [x] 7.2. [FE] Road and session card: both levels, themes, focus sentence, kinds of session, price; `learning-path-view.tsx`, `step-road.tsx`, `road.tsx`, `session-card.tsx` (AC6, AC42). `test`: `learning-path-view.test.tsx`
- [x] 7.3. [FE] `review-session.tsx`, `review-card.tsx`, page `learning-path/review`: suggested questions, ✓ with old and new score, "Xong buổi ôn", empty list (AC52, AC53). `test`: next to each file
- [x] 7.4. [FE] Practice page: last result and suggested words above the recorder; way back to the review; one question to repeat after a session; `question-practice.tsx`, `path-next-step.tsx` (AC16, AC52). `test`: `question-practice.test.tsx`

### 8. Check of Part 2

- [x] 8.1. Gates of section 15; data dictionary, endpoint index, business rules (AC47)
- [x] 8.2. `GET /learning-path/me` with 500 answered questions, before and after: at most 50 ms slower (design 7). `test`: `tests/benchmark/`

## Part 3: Mini Test, Milestone Test, Bands

### 9. Backend

- [x] 9.1. `assessment`: `restart` clears the old result; the second recording gets its own transcript (AC33). `test`: `T/practice/scoring-flow.test.ts`
- [x] 9.2. `practice`: status `RETRY`, one failed answer no longer ends a level test, the same attempt is sent again; paid mock tests keep their refund (AC33). `refund.service.ts`, `practice-listener.service.ts`, `mock-test.service.ts`, `attempt.service.ts`. `test`: `T/practice/level-test.test.ts`, `failure-and-refund.test.ts`
- [x] 9.3. `practice`: kind `mini`, milestone test with 14 questions, choice by themes; answers refused after 24 hours (AC22, AC26, AC32). `level-test.service.ts`, `mock-test.constants.ts`. `test`: `T/practice/level-test.test.ts`
- [x] 9.4. `LP`: Mini test starts, counts, is silent, is skipped; stage score with the test; report and `GET /report/:testId`; full mock test in the last 30 days (AC10, AC22 to AC25, AC49, AC54, Q1). `test`: `T/learning-path/mini-test.test.ts`
- [x] 9.5. `LP`: when a milestone test is offered and its price, paid try, `acceptedPoints`, 24 hours, result against both bands, AC31 (AC27 to AC32). `level-test.util.ts`, `milestone.util.ts`, `learning-path.service.ts`. `test`: the two rule tests and `T/learning-path/milestone-test.test.ts`
- [x] 9.6. `LP`: measured band, `422` for a lower band, practice average, 50 to 100 credits for each test (AC34 to AC36, AC41). `test`: `T/learning-path/milestone-test.test.ts`, `api.test.ts`

### 10. Frontend

- [x] 10.1. [FE] `mini-test-card.tsx`: start, skip with a confirmation, mock test in the last 30 days (AC23, AC49, Q1). `test`: next to the file
- [x] 10.2. [FE] `level-test-result.tsx` split by kind: report, milestone not passed (AC25, AC29). `test`: `level-test-result.test.tsx`
- [x] 10.3. [FE] Paid milestone test: price, confirmation, too few credits, price changed; `use-open-level-test.ts`, `path-notices.tsx` (AC28, AC29). `test`: `path-notices.test.tsx`
- [x] 10.4. [FE] Test room in `RETRY`, minutes of each test: `mock-test-room.tsx`, `test-end.tsx`, `mock-test.constants.ts` (AC33). `test`: `mock-test-room.test.tsx`
- [x] 10.5. [FE] Goal card and dialog: learning band, measured band, practice average, lowest choice (AC34 to AC36). `test`: next to the files

- [x] 10.6. [BE] [FE] Encouraging line: `encourage.util.ts`, `path-encouragement.tsx` (AC55). `test`: next to both files

### 11. Check of Part 3

- [x] 11.1. Gates of section 15; scoring, payment, requirements and data dictionary documents (AC47)

## Part 4: Goal and Exam Date

### 12. Goal

- [x] 12.1. [BE] `pace-options` with `examDate`, `fits`, `reachableBand`, without credits (AC37 to AC39). `test`: `T/learning-path/api.test.ts`
- [x] 12.2. [BE] News `MANY_MISSED` (AC51). `test`: `T/learning-path/stage.test.ts`
- [x] 12.3. [FE] One notice for a target that does not fit, in the survey, the goal dialog and the path page; no credits per week; note for a dense schedule (AC37 to AC40, AC50). `test`: `survey-wizard.test.tsx`, `goal-dialog.test.tsx`
- [x] 12.4. [FE] Question about a dense schedule: one day less, or keep it (AC51). `path-news.tsx`. `test`: next to the file
- [x] 12.5. Notes in the v1 spec, FE documents, `layout-and-index.md`, `handoff.md`, `backlog.md` (AC47)

## Part 5: Extras (can follow later)

### 13. Extras

- [x] 13.1. [BE] `PUT /learning-path/task/:id/swap` (AC48). `test`: `T/learning-path/api.test.ts`
- [x] 13.2. [FE] "Đổi câu khác" for a question without an answer; text when none is left (AC48). `test`: `session-card.test.tsx`
- [x] 13.3. [FE] Part 2 on the practice page: 1 minute to prepare and a note, "Nói luôn"; shared parts of `question-round.tsx` (Q3). `test`: `question-practice.test.tsx`, `mock-test-room.test.tsx`

## Part 6: Reminders

### 14. Reminders

- [x] 14.1. [BE] Kind `path_reminder` in `notification`, `reminder` in the path, `PUT /learning-path/reminder` (AC58). `test`: `T/learning-path/api.test.ts`, `T/notification/`
- [x] 14.2. [BE] `reminder.util.ts`: order, one a day, none after practice, breaks of 3 and 7 days, then silence (AC56, AC57). `test`: next to the file
- [x] 14.3. [BE] `jobs/path-reminder.producer.ts` and `.consumer.ts`, start in `src/index.ts`, two runs give one notification, an error of one learner does not stop the others (AC56). `test`: `T/learning-path/reminder.test.ts`
- [x] 14.4. [FE] `path-reminder-setting.tsx`, target of the notification in the bell and in push (AC58, AC59). `test`: next to the file, `notification.util.test.ts`, `push.service-worker.test.ts`
- [x] 14.5. Gates of section 15; queues document, configuration, endpoint index (AC47)

## 15. Gates of Each Part

- BE: `pnpm check`, `pnpm deps`, `pnpm test`, `pnpm build`
- FE: `pnpm lint`, `pnpm format:check`, `pnpm type-check`, `pnpm test:run`, `pnpm build`
- Every case named in AC46 that belongs to the part has a test
- A review of the whole diff of the part before it is called done

## 16. Release (Owner)

- [ ] 16.1. Part 1 can go live alone: seed, then `assign-themes.ts` without and with `--apply`
- [ ] 16.2. Check which scoring providers production uses. With Azure and Groq a free Mini test costs about 3,500 VND
- [ ] 16.3. Check the Android app: new status `RETRY`, removed route, new kinds of session
- [ ] 16.4. Backup of `learning_paths` and `learning_weeks`, then BE and FE of parts 2 to 4 together
- [ ] 16.5. `manual`: one learner goes through a stage: sessions in order, a review, skip and take the Mini test, the report, a milestone test not passed and a paid one; one old learner opens the converted path; phone and computer. Tried on 2026-12-25 in a browser with an in-memory database and fake scoring; to do once more with the real scoring
