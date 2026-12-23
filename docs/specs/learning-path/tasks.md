# Learning Path: Tasks

> Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Status: **Step 4: Implementation**, approved 2026-12-23.
> Three deliveries, one branch each, in both repositories, stacked in this order: `feat/learning-path` (delivery 1), `feat/learner-shell` (web frame, see [learner-redesign](../learner-redesign/tasks.md)), `feat/learning-path-core` (delivery 2), `feat/learning-path-milestones` (delivery 3). On 2026-12-24 the owner approved the screens, one run without stops, and local commits; the owner pushes.
> Evidence: `test` (file named), `code` (read only), `manual` (checked on screen). In each task the failing test comes first.

---

## Delivery 1: Foundations

### 1. Backend (`speprove-be`)

- [x] 1.1. `difficulty` on `Topic` and the Part 2 question: constants, models, create and update validation, DTO, mapper; not in learner responses (AC27, AC29). `test`: `tests/integration/content/topic.test.ts`, `question.test.ts`
- [x] 1.2. `difficulty` in the topic, question and forecast imports; filter in `TOPIC_LIST` and `QUESTION_LIST`, `MEDIUM` also matches documents without it (AC28). `test`: same files and `forecast.test.ts`
- [x] 1.3. `ATTEMPT_KIND` and `Attempt.kind`, set in `AttemptService.submit`; the index of design 8.2; `countByDay` groups by kind (AC35). `test`: `tests/integration/practice/attempt-persistence.test.ts`, `tests/integration/stats/dashboard-stats.test.ts`
- [x] 1.4. `src/scripts/backfill-attempt-kind.ts`: counts only without `--apply`, can run twice (AC35). `test`: `tests/integration/scripts/backfill-attempt-kind.test.ts`
- [x] 1.5. `verifyRegister` signs the learner in (AC1). `test`: `tests/integration/auth/security.test.ts`
- [x] 1.6. `FREE_SIGNUP_BALANCE` = 100 (AC42). `test`: `tests/integration/auth/security.test.ts`

### 2. Frontend (`speprove-fe`)

- [x] 2.1. Difficulty in the topic and question forms, columns, filters and the three imports, with types and schemas (AC28). `test`: `topic-form-dialog.test.tsx`, `question-form-dialog.test.tsx`, `topic-list-view.test.tsx`, `question-list-view.test.tsx`
- [x] 2.2. `verify-otp` loads the profile and enters the app; goes home until 6.2 exists (AC1). `test`: new `verify-otp` page test

### 3. Check of Delivery 1

- [x] 3.1. Gates of section 12. Documents of the changed parts: requirements (BR-01), data dictionary, endpoint index, authentication (AC36)
- [ ] 3.2. `manual`: sign up, land signed in; create, import and filter content by difficulty; dashboard numbers as before

## Delivery 2: Survey, Path and Weekly Sessions

### 4. Backend: what the module needs from the others

- [x] 4.1. `content`: `ContentUnitService.getCatalog()` (AC18). `test`: `tests/integration/content/catalog.test.ts`
- [x] 4.2. `practice`: `LEVEL_TEST_TYPE`, `LevelTestService`, `result.average`, list and active session without level tests (AC6, AC7, AC35). `test`: `tests/integration/practice/level-test.test.ts`
- [x] 4.3. `practice`: a failed level test writes no ledger row and sends no "refunded" notification (AC9). `test`: `tests/integration/practice/level-test.test.ts`
- [x] 4.4. `practice`: `LearnerResultService`, the new `Attempt` index and `practice/public.ts` (AC16, AC37). `test`: `tests/integration/practice/learner-result.test.ts`
- [x] 4.5. `billing`: `REWARD`, the two notes, `PricingService` in `public.ts` (AC44). `test`: `tests/integration/billing/wallet.test.ts`
- [x] 4.6. `account`: `onboardedAt`, `getGoal`, `updateGoal`, the two schemas in `public.ts` (AC2, AC4). `test`: `tests/integration/account/account.test.ts` and its response snapshot

### 5. Backend: module `learning-path`

- [x] 5.1. Constants, the two models with their indexes, repositories with `saveIfCurrent`, DI (AC12). `test`: `tests/integration/learning-path/persistence.test.ts`
- [x] 5.2. `rules/milestone.util.ts`: hours, weeks, wait, tight exam (AC13, AC14). `test`: next to the file
- [x] 5.3. `rules/focus.util.ts`: focus, unknown focus, suggestion after 10 answers (AC16, AC48, AC49). `test`: next to the file
- [x] 5.4. `rules/week.util.ts`: blocks, choice of questions, first week within the balance, exam month, starter week, price per pace, stops of the road (AC15 to AC21, AC37, AC47). `test`: next to the file
- [x] 5.5. `rules/progress.util.ts`: tasks, sessions, steps (AC22, AC23, AC46). `test`: next to the file
- [x] 5.6. `rules/goal.util.ts`: every row of design 2.4.7 (AC26). `test`: next to the file
- [x] 5.7. `path-sync.service.ts`: load, steps of design 2.3 without the milestone test, save, reward of the step (AC10, AC12, AC24, AC37, AC44, AC46). `test`: `tests/integration/learning-path/sync.test.ts`, with two parallel requests
- [x] 5.8. `GET /me`, `PUT /goal`, `GET /pace-options`, `POST /test` (placement), `PUT /task/:id/complete`; route, validation, mapper, `src/main` wiring (AC4, AC7, AC22, AC32, AC33, AC47, AC48). `test`: `tests/integration/learning-path/api.test.ts`, `route-inventory.test.ts`

### 6. Frontend

- [x] 6.1. `features/learning-path/`: api, query, types, schema, constants; routes, `proxy.ts`, sidebar and bottom bar entries; refresh on the two socket events (AC21). `test`: query test
- [x] 6.2. Survey wizard with the defaults of AC3, credits per week, test offer (AC3, AC5, AC47). `test`: `survey-wizard.test.tsx`: "Continue" five times sends the defaults
- [x] 6.3. `onboarding-gate`; `login`, `auth/callback` and `verify-otp` redirects (AC2, AC21). `test`: `onboarding-gate.test.tsx`
- [x] 6.4. Main page: road, whole journey, today's session, week, goal and its dialog, notices, starter week, news; phone layout (AC14, AC21, AC26, AC38, AC45, AC49). `test`: `learning-path-view.test.tsx`, one case per stage
- [x] 6.5. Mock test room labels and notice; `level-test-result` (AC8, AC9, AC11). `test`: `level-test-result.test.tsx`
- [x] 6.6. Practice page: way back and word tab; result of a `REDO` beside the first one; ledger texts (AC22, AC31, AC44). `test`: `redo-comparison.test.tsx`

### 7. Check of Delivery 2

- [x] 7.1. Gates of section 12. Documents: requirements, scoring flow, payment and credit, endpoint index, data dictionary, system overview (AC36)
- [ ] 7.2. `manual`, three new accounts: one enters a band, one takes the test, one chooses "Later" and answers 5 questions. Then change the pace and the target in the middle of a week

## Delivery 3: Milestone Tests, Progress, History

### 8. Backend

- [x] 8.1. `rules/milestone.util.ts`: opening by date and study time, early opening, wait after a lower result (AC25, AC39, AC40). `test`: next to the file
- [x] 8.2. Sync and `POST /test` for the milestone test: passed, lower, several milestones at once, target reached, reward once per band (AC41, AC43, AC44). `test`: `tests/integration/learning-path/milestone-test.test.ts`
- [x] 8.3. `AssessmentService.getFluencyMetrics` and `GET /progress` (AC30). `test`: `tests/integration/learning-path/progress.test.ts`
- [x] 8.4. `GET /week` in pages (AC50). `test`: `tests/integration/learning-path/history.test.ts`

### 9. Frontend

- [x] 9.1. Open test notice, milestones on the journey, congratulation screen (AC40, AC41, AC45). `test`: `learning-path-view.test.tsx`
- [x] 9.2. Progress tab (AC30). `test`: `progress-view.test.tsx` and `progress.util.test.ts`, with too little data
- [x] 9.3. History tab, with the link to the detail of an answer (AC50). `test`: `progress-view.test.tsx`

### 10. Check of Delivery 3

- [x] 10.1. Gates of section 12. Documents: test plan, endpoint index, index (AC36)
- [ ] 10.2. `manual`: pass and miss a milestone test (dates moved in a local database), read the progress and an old week

## 11. Owner

- [ ] 11.1. Check the Cambridge hours in a browser (requirements 2.2.4)
- [ ] 11.2. Run the backfill of 1.4 after the first deployment, or skip it when the database is seeded again
- [ ] 11.3. Set the difficulty of the topics and cue cards of the active forecast. The path works before that

## 12. Gates

- [x] 12.1. BE: `pnpm check`, `pnpm test`, `pnpm deps`, `pnpm build`
- [x] 12.2. FE: `pnpm lint`, `pnpm type-check`, `pnpm test:run`, `pnpm build`
- [ ] 12.3. All cases of AC34 have a test; final summary mapped to the acceptance criteria

## 13. Decisions Made During the Run

Listed here for the owner to confirm.

- 13.1. The catalog gives the number of words of a question (`wordCount`), counting only words a learner can open.
- 13.2. Whether a milestone fits before the exam is computed on read, not stored. The page lists only the milestones that fit, at least one (AC14).
- 13.3. The starter week follows the level sample: an answer recorded elsewhere removes its task, a silent answer brings one back.
- 13.4. When every topic or cue card was used in a week, one can be used again, so a long week is never left short.
- 13.5. A week without any question is not saved, so it is built as soon as content is published.
- 13.6. When a learner lowers their level below a passed milestone, that milestone is listed again as still to do. It pays no second reward.
- 13.7. A level test is drafted first and saved after that, because MongoDB does not allow parallel reads in a transaction (design 2.5.2).
- 13.8. While a placement test is open, its own answers do not count for the level sample, so the level does not change twice.
- 13.9. The first week is shortened to the balance also when the learner changes the goal in that week.
- 13.10. A milestone test counts as passed when its result is above the current level. One without words does not count, up to 3 times; after that it counts as a lower result.
- 13.11. A test that passes several milestones at once pays one reward of 50 credits, and all those bands count as rewarded.
- 13.12. The history leaves out the starter sessions that were not done, because the real path took their place.
- 13.13. The average of the last 10 scored answers is the last column of the table on the progress page; the drawing had no place for it.
- 13.14. A result in the history opens the answer in a dialog, so it also works when the question has left the forecast.
