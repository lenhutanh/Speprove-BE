# Admin Question Bank: Tasks (Backend and Frontend)

> Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**). Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Status: **Draft** (step 3, revised 2026-12-17). Waiting for approval.
> One branch `feat/admin-question-bank` in each repo, from `main`. The backend tasks come first. Each task has its test written first and is ticked only when its own checks pass. Nothing is committed unless the owner asks. Prettier runs only on the files of the task, never on `.`. Vocabulary and forecast unlink are the parked specs `admin-vocabulary` and `forecast-links`.

---

## 1. Backend

- [x] 1.1. [BE] Create the branch from `main`. Add `QUESTION_LIMITS.IMPORT_MAX` (100) and `IMPORT_RATE` to `question.constants.ts` (AC26, AC30).
- [x] 1.2. [BE] `TopicService.getNames(ids)` (one query, a map id to name) with its unit test (AC21).
- [x] 1.3. [BE] Enrich `QuestionService.getList` with `topicName` and `parentContent` (one `getNames` call, one query for the parents of the page); add the two optional fields to `QuestionResponseDto`; unit and integration tests, including a page with no topic and no parent, and a fixed query count (AC21, AC32).
- [x] 1.4. [BE] Move the body of `QuestionService.findOrCreateMany` into a private `resolveMany` that also returns how many items were created; `findOrCreateMany` keeps its result. The existing question and forecast import tests pass with no change (design 6.1).
- [x] 1.5. [BE] `POST /question/import`: `importQuestionsSchema` (union on `part` 1 or 3, `contents` 1 to `IMPORT_MAX`, a repeated normalised content refused with its index, unknown fields stripped), `QuestionService.importContents` (target checked, one transaction, `{ created, reused }`, one log line without text), controller and route with the rate limit and `QUESTION:CREATE`; unit and integration tests (new, reused, a reused inactive question keeps its status, a repeated item, a missing target, a target that is not a cue card, the largest valid body (record whether the default body limit accepts it; if it answers `413`, stop and fix it as decision 6.6 says), `429`, `401`, `403`) (AC17 to AC19, AC29 to AC31).
- [x] 1.6. [BE] An `explain` check in the integration test of the import lookup and of the `topicId` and `parentId` filters on a few thousand questions: they use the existing indexes (AC32).
- [x] 1.7. [BE] Update `docs/08-integration-contracts/03-endpoint-index.md` (the new route and the new fields) and any other document of design 2.7. Run `pnpm check`, `pnpm test` (with `TMPDIR` on a disk with 500 MB free) and `pnpm build`, and compare `pnpm check` with `main`.

- [x] 1.8. [BE] `GET /topic/:id` and `GET /question/:id` (read one, `404`, `422`), `getById` in both services (the question read shares `withContext` with the list), routes, integration tests, endpoint index and route snapshot (AC35).

## 2. Frontend

- [x] 2.1. [FE] Create the branch from `main`. Move `bank-picker-dialog.tsx` and its test from `features/forecast/components/admin/` to `src/components/shared/`, update the imports; the forecast tests pass with no change.
- [x] 2.2. [FE] Move `getBankTopics`, `getBankQuestions`, their query hooks and their types from `features/forecast/` to `features/question-bank/`; forecast imports them; the forecast tests pass with no change (requirements 6.1).
- [x] 2.3. [FE] `question-bank.constants.ts` (statuses, parts, categories with labels, limits, import maximum), `question-bank.type.ts` and `question-bank.schema.ts` (topic form, the question union by part, the import list) with `question-bank.schema.test.ts`: every bound, a repeated normalised text, each part (AC11, AC16, AC26).
- [x] 2.4. [FE] `question-bank.api.ts` and `question-bank.query.ts`: lists, creates, updates, status and import, each mutation returning its invalidation (design 3.4.1), the list keeping its previous rows; `question-bank.query.test.tsx` with MSW (AC24, AC33).
- [x] 2.5. [FE] Dropped: the shared `BankRow` list was replaced by the shared `DataTable` (design 3.2.1).
- [x] 2.6. [FE] `src/hooks/use-confirm-action.ts` with its test: request, cancel, confirm success, confirm error, pending state (AC23).
- [x] 2.7. [FE] `components/shared/import-json-panel.tsx` (the panel inside the question dialog) with its test: paste, file (and a file over 256 KB refused), sample, a format error with its path, the summary, confirm, the report, a failed request keeps the dialog (AC16, AC20, AC34).
- [x] 2.8. [FE] Topics: `use-topic-filters.ts`, `topic-columns.tsx`, `topic-form-dialog.tsx`, `topic-list-view.tsx`, `app/[locale]/admin/topics/page.tsx` with tests (states, filters in the URL, add, edit sends only the change, turn on or off with its confirm, row menu per permission) (AC2 to AC8).
- [x] 2.9. [FE] Questions: `use-question-filters.ts` (invalid ids and enum values ignored), `question-columns.tsx`, `question-form-dialog.tsx` (a part selector, fields by part, a locked parent, a server-searched topic select, the add and JSON tabs), `question-list-view.tsx` (the part `Tabs`, no All tab, the chips), `app/[locale]/admin/questions/page.tsx` with tests (AC9 to AC15, AC33, AC34).
- [x] 2.10. [FE] The JSON tab of `question-form-dialog.tsx`, opened from a topic row (Part 1) and from a cue card row (Part 3), tested in `question-form-dialog.test.tsx` (AC17, AC18, AC20).
- [x] 2.11. [FE] Enable "Chủ đề" and "Câu hỏi" in `admin-nav.ts` (AC1).
- [x] 2.12. [FE] Docs of this change (the index and the pages that list the admin screens). Run `pnpm format:check`, `pnpm type-check`, `pnpm lint`, `pnpm test:coverage` and `pnpm build`; new code at least 80% coverage, duplication at most 3%, no code comments (AC27, AC28).
- [x] 2.13. [FE] Rework of the child screens (AC8, AC14, AC36): `getById` requests with their query hooks and tests; `useQuestionFilters(scope)` and `QuestionListView` with a `scope`; `question-scope-view.tsx`; the `[id]` pages; remove "Thêm câu hỏi" and "Thêm câu Part 3" from the row menus and the `parentId` chip; the add button of a scoped list locks the parent.
- [x] 2.14. [FE] `components/layout/breadcrumb-label.tsx` (context, `useBreadcrumbLabel`), `admin-breadcrumb.tsx` (the header breadcrumb) and its use in `AdminShell`, with tests; `Breadcrumb` of `components/layout` takes a `className`.
- [ ] 2.15. [FE] Manual check with an admin account and with an account lacking permissions against AC1 to AC20 and AC29, then a visual check at a narrow and a wide width in light and dark mode.

## 3. Draft Lifecycle (decisions 6.8 to 6.12 resolved; waits for approval to start)

- [x] 3.1. [BE] `DRAFT` in `TOPIC_STATUS` and `QUESTION_STATUS` and the model enums; admin create and import create drafts; the forecast import still creates `ACTIVE` (AC37).
- [x] 3.2. [BE] The transition function and the status routes (AC38).
- [x] 3.3. [BE] The reads that test for `INACTIVE` become "not `ACTIVE`", with a test of a draft in each (AC39).
- [x] 3.4. [BE] `DELETE /topic/:id` and `DELETE /question/:id` for drafts, the refusals for a live item, a cue card with children and a Part 1 question under a draft topic (AC40).
- [x] 3.5. [BE] The forecast link services accept `ACTIVE` targets only (AC41).
- [x] 3.6. [BE] The bulk activation of the drafts of one parent (decision 6.9), the endpoint index, the route snapshot, `pnpm check`.
- [x] 3.7. [FE] `DRAFT` in the constants and labels, the filter, the badge, the row menus by status with their confirms, the delete and activate mutations and their tests (AC42, AC43).
- [x] 3.8. [FE] The import message, "Kích hoạt tất cả bản nháp" on the parent pages, `status=ACTIVE` in the forecast bank pickers (AC44).
- [x] 3.9. [BE][FE] Voice: `DRAFT` in `VOICE_STATUS`, create as draft, transitions, delete a draft, `INACTIVE` checks become "not `ACTIVE`", the admin voice page and the tests (AC45).
- [x] 3.10. [BE] Import of cue cards (AC46) and of topics (AC47) in the same style as the questions import.
- [x] 3.11. [FE] The topic dialog with two tabs and the JSON panel for topics and for cue cards (AC46, AC47).

## 4. End

- [ ] 4.1. Final summary mapped to AC1 to AC45 and decisions 6.1 to 6.12, and what is left over (vocabulary, forecast unlink, delete of topics and questions, counts of children, the import from the root of a list).
