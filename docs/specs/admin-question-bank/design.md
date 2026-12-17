# Admin Question Bank: Design (Backend and Frontend)

> Repositories: `speprove-be` (**[BE]**) and `speprove-fe` (**[FE]**). Requirements: [requirements.md](./requirements.md).
> Scope: topics and questions. The vocabulary and forecast-unlink parts of the first design moved to the parked specs `admin-vocabulary` and `forecast-links`.
> Status: **Draft** (step 2, revised 2026-12-17; sections 2.8 and 3.6, the draft lifecycle, added the same day). Waiting for approval. Points need your decision (section 7).

---

## 1. Overview

1.1. **Approach.** Two table pages (topics, questions) built with the shared `DataTable` (as the voice page) under a `FilterBar`, with a row menu in the last column. A tree is walked one level at a time: "Xem câu hỏi" on a topic opens `/admin/topics/[id]` and "Xem câu Part 3" on a cue card opens `/admin/questions/[id]`. Each of these pages reuses the question list with the part and the parent fixed, and shows a breadcrumb in the admin header whose list link goes back to the plain list (no filter is carried). Adding and importing are one action, "Thêm câu hỏi", on these pages and on the questions page: one dialog with two tabs, "Thêm một câu" and "Nhập từ JSON" (Part 1 and Part 3 only), with the parent filled and locked on the topic page and the cue card page. There is no add or import on a row of a list, because the admin must see the existing questions first. The questions page has a tab per part and no "All" tab; the columns follow the part, and the part is Part 1 when the URL has none. Every list, search and filter comes from the backend, none is done in the browser.

1.2. **Why there is no `question/counts`.** The first design showed the number of children on each row, which needed a batched count endpoint (the topic module cannot call the question module, so the count cannot ride in the topic list). It is left out: the row already links to the children list, which shows them. Fewer endpoints, no second request per page, no stale count. It can return later as one endpoint if the admins ask for it. The question list does carry `topicName` and `parentContent`, because `question` may call `topic` and may read its own Part 2 rows.

1.3. **Alternatives considered.**

- **A list of rows (`BankRow`) instead of a table.** Built first and dropped after review: the rows looked empty. A table with a column per label reads better, and a long content column wraps.
- **A separate import dialog.** Dropped: adding and importing are the same action, so one dialog with two tabs.
- **A split view like the forecast panels.** Rejected: those panels are bound to forecast links (`forecastId`, `order`), and a narrow pane cannot hold the fields and actions of a question.
- **A new endpoint per parent** (`GET /topic/:id/questions`). Rejected: `GET /question?topicId=` and `?parentId=` already exist.
- **A `GET /topic/:id` and `GET /question/:id`** to label a chip. Rejected: the label comes from the loaded rows, with a neutral fallback (AC10).

## 2. Backend Changes **[BE]**

### 2.1. Constants

2.1.1. `QUESTION_LIMITS.IMPORT_MAX` (question module), 100 (decision 6.6 of the requirements), and `IMPORT_RATE` (a limit and a window, for example 10 requests per 60 000 ms) next to it. Both `as const`.

### 2.2. Endpoints

| Method and path           | Permission        | Request                                                                                          | Answer                                             | Req.                   |
| :------------------------ | :---------------- | :----------------------------------------------------------------------------------------------- | :------------------------------------------------- | :--------------------- |
| `GET /question` (changed) | `QUESTION:LIST`   | unchanged parameters                                                                             | each question gains `topicName?`, `parentContent?` | AC9, AC21              |
| `GET /topic/:id`          | `TOPIC:LIST`      | an id                                                                                            | one topic                                          | AC35                   |
| `GET /question/:id`       | `QUESTION:LIST`   | an id                                                                                            | one question with `topicName?`, `parentContent?`   | AC35                   |
| `POST /question/import`   | `QUESTION:CREATE` | `{ part: 1, topicId, contents }` or `{ part: 3, parentId, contents }` or `{ part: 2, cueCards }` | `{ created, reused }`                              | AC17, AC18, AC19, AC30 |

2.2.1. `topicName` comes from one `TopicService.getNames(ids)` call for the distinct topic ids of the page; `parentContent` from one query of the Part 2 questions of the page. A page therefore costs the list query, one count (the list framework already does it), one topic read and one parent read, whatever the number of rows.

2.2.2. The import validates `part` first. The target must exist (`404`); for Part 3 it must be a Part 2 question (`422` with `PARENT_NOT_CUE_CARD`). `contents` has 1 to `IMPORT_MAX` texts, each trimmed, 1 to `QUESTION_LIMITS.CONTENT_MAX`; a repeated normalised text is refused with `422` and its index, as `importForecastSchema` does with its duplicate check. Unknown fields are stripped by the schema.

### 2.3. By Module

2.3.1. **`topic`:** `TopicService.getNames(ids): Promise<Map<string, string>>`, one query by `_id $in`, projected to `name`.

2.3.2. **`question`:**

- `QuestionService.getList` enriches the page with the two lookups of 2.2.1; `QuestionResponseDto` gains the optional `topicName` and `parentContent`; the mapper is unchanged.
- `QuestionService.importContents(target, contents)`: checks the target, runs the lookup and the batch insert that `findOrCreateMany` already has, and returns `{ created, reused }`. The body of `findOrCreateMany` moves to a private `resolveMany(items)` that returns the entities and the number created; `findOrCreateMany` keeps returning the entities, so the forecast import is untouched. The write runs in `transactionRunner.run`.
- A reused question keeps its status and its fields (an inactive one stays inactive).
- Route `POST /question/import` is declared before the `/:id` routes, behind `rateLimitMiddleware(IMPORT_RATE…)` keyed by the account (the middleware already uses `req.user.id`), then `hasPermission('QUESTION:CREATE')`, then `validateMiddleware`.
- The service logs one line per import (`logger.info`) with the account id, the target id and `{ created, reused }`, and no text (AC31).

### 2.4. Errors and Rules

2.4.1. Existing shared `ERROR_CODES` are reused (`NOT_FOUND`, `BUSINESS_RULE_VIOLATION`); new messages in the question module's `*_MESSAGES`: `PARENT_NOT_CUE_CARD`, `IMPORT_DUPLICATE`. A repeated item is a Zod issue (`422`) with its path.

### 2.5. Permissions and Security (AC29, AC30)

| Route                                                                           | Guards, in order                                                               |
| :------------------------------------------------------------------------------ | :----------------------------------------------------------------------------- |
| `GET /question`                                                                 | `isAuthorized`, `hasPermission('QUESTION:LIST')` (unchanged)                   |
| `POST /question/import`                                                         | `isAuthorized`, rate limit by account, `hasPermission('QUESTION:CREATE')`, Zod |
| `POST /question`, `PUT /question/:id`, `PUT /question/:id/status`, topic routes | unchanged (the frontend starts to use them)                                    |

2.5.1. Checks that the tests prove: `401` without a token, `403` without the permission, `429` over the rate, `422` for a bad id, a text over the bound, a list over the maximum and a repeated item, `404` for a missing target, and that unknown body fields never reach the write. The regex search escapes its input (the list framework already does), and a topic or question that is turned off is never returned to learners by any new code (nothing here touches the learner reads).

2.5.2. The admin routes trust the permission of the token and nothing from the body about who writes; the audit fields come from the base schema.

### 2.6. Performance (AC32)

2.6.1. Query counts are fixed: a list page is 4 queries, an import is 1 target read, 1 lookup of the existing questions (by the unique scope index `{part, topicId, parentId, normalizedContent}`), 1 bulk insert, inside one transaction. The unique index serves the import lookup and the filters by `part`, `topicId` or `parentId`; `part` and `status` have their own index.

2.6.2. The text search is an unanchored case-insensitive regex, which no index can serve; it scans the filtered set. At the size of the bank (thousands of questions) and with the page limit it is acceptable, and the same search is already used by the forecast picker. If the bank grows, a text index is the next step; it is noted in `docs/plan/technical-debt.md` only if the integration `explain` test shows a problem.

### 2.7. Documents and Tests

2.7.1. Documents updated in the same change: `docs/08-integration-contracts/03-endpoint-index.md` (the new route and the new fields), `docs/03-architecture/06-data-dictionary.md` only if an answer changes, and the question parts of `docs/01-introduction/02-requirements.md` if it lists admin features.

2.7.2. Tests, written before the code: unit tests of `getNames`, `getList` enrichment and `importContents`; integration tests for the enriched list (a page with Part 1, Part 3, and a question with no parent), the import (created, reused, a reused inactive keeps its status, a repeated item, a missing target, a target that is not a cue card, the largest valid body, rate limit, `401`, `403`) and that the forecast import still passes unchanged.

### 2.8. Draft Lifecycle (AC37 to AC41, AC45)

2.8.1. **Constants.** `TOPIC_STATUS` and `QUESTION_STATUS` gain `DRAFT` (`as const`, type derived). The model enums follow; the default on the model stays `ACTIVE`, and the service sets `DRAFT` for the admin create routes and the import, so the forecast import (which inserts through `findOrCreate`) keeps creating `ACTIVE`. Existing documents are not touched.

2.8.2. **Transitions.** A pure function in the module's `*.util.ts` returns whether a change is allowed; the `PUT /:id/status` service reads the item, asks it, and answers `422` when not. The body schema accepts `ACTIVE` and `INACTIVE` only, because nothing goes back to `DRAFT`.

2.8.3. **Reads that serve learners.** The learner reads (`onlyActive` in the forecast repositories, `isOfferedQuestion`) already select `ACTIVE` only, so they exclude a draft. The checks for `INACTIVE` in the forecast services stay as they are: a draft is never linked (2.8.5) and never goes back to a draft, so a link never points to one. Tests cover the summary of a draft, and the forecast import and the link routes with a draft.

2.8.4. **Delete.** `DELETE /topic/:id` and `DELETE /question/:id` (permission by decision 6.8) read the item and answer `409` unless it is `DRAFT`. A cue card also counts its Part 3 questions (same module) and answers `409` when there are any. `QuestionService.createNew` and the import refuse a Part 1 target that is a draft topic (`422`, a message of its own), which is what makes a draft topic safe to delete without asking the question module (decision 6.10). The delete is a hard delete: a draft has no links, because of 2.8.5.

2.8.5. **Links.** `ForecastTopicService.importTopics` asks `TopicService.assertAllLinkable` (not found `404`, a draft `400`); `ForecastQuestionService.importQuestions` refuses a draft question (`400`). `TopicService.findOrCreateMany` and `QuestionService.findOrCreateMany`, which the forecast import uses, refuse a draft they would reuse (`400`). A paused item stays linkable, as today. The shared status values and the transition rule live in `content/content-status.constants.ts` and `content-status.util.ts`; `TOPIC_STATUS` and `QUESTION_STATUS` are the same object.

2.8.6. **Voice (AC45).** `VOICE_STATUS` gains `DRAFT`. `createFromCatalog` sets `DRAFT` instead of `INACTIVE`; the model default `INACTIVE` stays for old data. `PUT /voice/:id/status` takes `ACTIVE` and `INACTIVE`; a draft goes to `ACTIVE` only (activating it keeps the existing sample-audio and default rules). `DELETE /voice/:id` deletes a draft only (`409` otherwise); a draft is never the default and never linked, so no check in another module is needed. The learner reads already select `ACTIVE`; the `INACTIVE` checks in `voice.service.ts` become "not `ACTIVE`" with tests. The admin voice page is changed in the same way as 3.6.1 (this edits merged code).

2.8.7. **Import.** `importContents` creates drafts (decision 6.9); reused items keep their status. A bulk "activate the drafts of this parent" is one extra route per parent kind, or one body with a `parentId`; it activates only drafts and reports the count.

## 3. Frontend Changes **[FE]**

### 3.1. Structure

```
src/features/question-bank/          topics and questions
  question-bank.constants.ts         statuses, parts, categories, limits, import max (permissions stay)
  question-bank.type.ts, .schema.ts, .api.ts, .query.ts
  hooks/use-topic-filters.ts, use-question-filters.ts
  components/admin/
    topic-list-view.tsx, topic-columns.tsx, topic-form-dialog.tsx
    question-list-view.tsx (also the child list of a topic or a cue card), question-columns.tsx,
    question-form-dialog.tsx (add and import tabs), question-scope-view.tsx (topic page and cue card page)
src/components/shared/
  bank-picker-dialog.tsx             moved from features/forecast (add-only)
  import-json-panel.tsx             new, generic (the JSON tab of the question dialog)
  data-table.tsx, row-actions.tsx   reused
src/hooks/use-confirm-action.ts      new, small
src/app/[locale]/admin/{topics,questions}/page.tsx and [id]/page.tsx
src/components/layout/breadcrumb-label.tsx   context and `useBreadcrumbLabel`
src/app/[locale]/admin/_components/admin-breadcrumb.tsx   the header breadcrumb
```

3.1.1. `forecast.api.ts` and `forecast.queries.ts` drop `getBankTopics`, `getBankQuestions` and their types and import them from `features/question-bank`; the forecast pickers import `bank-picker-dialog` from `components/shared`. No behaviour of forecast changes.

### 3.2. Reused and New

| Reused as it is                                                                                                                                          | New                                                                                                            |
| :------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| `DataTable`, `FilterBar`, `SearchInput`, `RowActions`, `ConfirmDialog`, `PageHeader`, `PermissionGuard`, `HasPermission`, `StatusBadge`, `AppPagination` | `ImportJsonPanel` (generic, from the pattern of `forecast-import-dialog.tsx`)                                  |
| `Sheet`, `Tabs`, `Dialog`, `Select`, `Form`, `FormInput`, `FormSelect`, `FormTextarea`                                                                   | `useConfirmAction` (about 30 lines: it holds the pending request and returns the props of one `ConfirmDialog`) |
| `useQueryParams`, `useDebounce`, `BankPickerDialog` (moved, no change of behaviour)                                                                      | the column definitions, the forms, the filter hooks                                                            |

3.2.1. The columns of each page are plain `DataTableColumn` lists in `topic-columns.tsx` and `question-columns.tsx`, with the row menu items built next to them. A turned-off question is drawn lighter. `DataTable` shows `Skeleton` rows while loading, the empty state and `AppPagination`; the page adds an error state with a retry. `voice-list-view.tsx`, `use-voice-filters.ts` and `voice-form-dialog.tsx` are the models for the views, the filter hooks and the forms. `use-voice-actions.ts` is not generalised: its texts and actions are voice-only.

3.2.2. Row numbers on a paginated list are `(page - 1) × limit + index + 1`.

### 3.3. Screens

3.3.1. **Topics (`/admin/topics`; AC3 to AC8).** `PageHeader`, `FilterBar` (search, status select, the add button in `actions`), `DataTable` (name, slug, status, created date, menu). Row menu: Chỉnh sửa, Tạm dừng or Kích hoạt, Xem câu hỏi (link to `/admin/topics/[id]`). Status goes through `ConfirmDialog` and `useConfirmAction`, with the text of AC7.

3.3.2. **Questions (`/admin/questions`; AC9 to AC15).** A `Tabs` bar (Part 1, Part 2, Part 3) writes `part` to the URL (Part 1 when it is missing or invalid); the columns come from the part. `FilterBar` has the search, a topic autocomplete (Part 1), a category select (Part 2) and a status select. The topic autocomplete is a text box with suggestions from `GET /topic?search=&limit=20` as the admin types, with a × to clear it, so it never loads the whole bank (AC33). Without `TOPIC:LIST` it is not rendered and the Part 1 choice of the question dialog is disabled with a reason (AC11). One question dialog with a part selector; the fields come from a map by part and the schema is a Zod discriminated union on `part`, as the backend. In edit mode the part and the parent are text. A cue card row has Xem câu Part 3 (a link to `/admin/questions/[id]`).

3.3.3. **Topic page and cue card page (`/admin/topics/[id]`, `/admin/questions/[id]`; AC36).** `QuestionListView` takes an optional `scope`: `{ part: 1, topicId }` or `{ part: 3, parentId }`. With a scope the part, the topic and the cue card are fixed, the part tabs, the topic autocomplete and the category select are not shown, and the parent column is left out. The page loads the parent with `GET /topic/:id` or `GET /question/:id` and shows its name or content, its status, and a not-found state when the answer is `404`. There is no back button, because the breadcrumb already links to the plain list. The add button opens the question dialog with the parent locked. The breadcrumb lives in the admin header: `AdminShell` wraps its content in `BreadcrumbLabelProvider`; a page calls `useBreadcrumbLabel(label)` for the last item, and the header builds the earlier items from the path, `ADMIN_NAV_GROUPS` and `ADMIN_EXTRA_PAGES` (the pages that are not in the menu), so every admin page gets one. A page without a label is shown as its section, which is correct and never a placeholder; a page whose record is missing sets a not-found label. The admin forecast page sets its label too. The list item links to the plain list route. The breadcrumb does not wrap; the last item is cut with an ellipsis when it is long.

3.3.4. **Import (AC16 to AC20).**** It is the second tab of the question dialog, available for every part; Part 2 takes cue card objects (`importCueCardsSchema`) and needs no parent. `ImportJsonPanel` takes a sample string, a Zod schema, a function that turns the parsed value into a summary line, an optional `disabledReason` and `onSubmit`. It shows the paste box, the file button (a `.json` file over 256 KB is refused before it is read), the sample button, the first error with its path, the summary and the confirm button; after a success it shows the counts. The question dialog passes the schema (a list of 1 to `IMPORT_MAX` texts of 1 to 1000 characters with no repeated normalised text, equal to the backend), the sample by part and its mutation. Until a topic or a cue card is chosen the button is off and says why; on the topic page and the cue card page it is already chosen. The panel shows that reused items keep their status.

### 3.4. Data Chain (frontend)

| Layer      | `question-bank`                                                                                                                     |
| :--------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| api        | `topicAdminApi`: `getAll`, `create`, `update`, `setStatus`; `questionAdminApi`: `getAll`, `create`, `update`, `setStatus`, `import` |
| query keys | `bankKeys.topics(params)`, `bankKeys.questions(params)`                                                                             |
| mutations  | one per write, each returns its invalidation (`Promise.all`) in `onSettled`                                                         |
| types      | `TopicType`, `QuestionType` (the three parts as a union), `ImportQuestionsPayload`, `ImportReport`                                  |
| schema     | `topicSchema`, `questionSchema` (union), `importQuestionsSchema`                                                                    |

3.4.1. Invalidation (AC24):

| Change                                        | Keys refreshed                                                                |
| :-------------------------------------------- | :---------------------------------------------------------------------------- |
| Topic created, renamed, turned on or off      | topic lists, the forecast picker topic list, the question lists (`topicName`) |
| Question created, edited, on or off, imported | question lists, the forecast picker question list                             |

3.4.2. `question-bank.constants.ts` gains the statuses (the frontend already has `CONTENT_STATUS` and `PART_KIND` in `@/constants`, reused), `PART2_CATEGORY` with its labels, `TOPIC_LIMITS`, `QUESTION_LIMITS` (with `IMPORT_MAX`), all `as const` and equal to the backend (AC26).

### 3.5. URL State and Safe Input (AC33, AC34)

| Page      | Parameters                                                            |
| :-------- | :-------------------------------------------------------------------- |
| Topics    | `search`, `status`, `page`                                            |
| Questions | `part`, `search`, `topicId`, `parentId`, `category`, `status`, `page` |

3.5.1. An unknown enum value or an id that is not a valid ObjectId is ignored. `page` returns to 1 when a filter changes (`useQueryParams` does it). Text is rendered as React text, never as HTML; the sample and the file are parsed with `JSON.parse` and checked by the schema before anything is sent. Search input goes through `useDebounce`; the list keeps its previous rows while the next page loads (`placeholderData: keepPreviousData`).

### 3.6. Draft Lifecycle (AC42 to AC44)

3.6.1. `CONTENT_STATUS` in `@/constants` gains `DRAFT`; `CONTENT_STATUS_LABEL` gains "Bản nháp"; `StatusBadge` already has the label. The status filter lists the three. The row menus are built by status, as in AC43, with `useConfirmAction` for Kích hoạt and Xoá nháp. A delete mutation and an activate mutation join the query file, each invalidating the same keys as the status mutation. The forecast bank pickers send `status=ACTIVE`. The import dialog says that the new items are drafts and, on the parent pages, offers "Kích hoạt tất cả bản nháp".

## 4. Data Flow

4.1. **Open the questions page on Part 1:** `GET /question?part=1&page=1` → rows with `topicName`.

4.2. **From a topic:** row menu "Xem câu hỏi" → `/admin/questions?part=1&topicId=…` → the same list, filtered, with a chip.

4.3. **Import Part 1 questions into a topic:** row menu "Nhập câu hỏi" → paste → the frontend validates → "Nhập" → `POST /question/import` → `{ created, reused }` → the dialog shows the counts → the lists refresh.

## 5. Error Handling and Edge Cases

| Case                                                 | Behaviour                                                                |
| :--------------------------------------------------- | :----------------------------------------------------------------------- |
| Same content in the same scope on create or edit     | Backend message as a toast, the dialog stays open (AC15)                 |
| Import has a repeated text                           | The frontend shows the item before sending; the backend `422` names it   |
| Import target missing, or not a cue card             | `404` or `422` toast; the dialog stays open                              |
| Import reuses a question that is turned off          | It stays off; the report counts it as reused                             |
| Import over the rate limit                           | `429` toast with the retry time; nothing is written                      |
| The admin lacks `QUESTION:CREATE`                    | Add and import actions are hidden (AC2); the backend still answers `403` |
| A topic is turned off while a question list shows it | The list refreshes after the mutation settles; the label stays           |
| The chip's parent has no row on the page             | The chip shows "Chủ đề đã chọn" or "Cue card đã chọn"                    |

## 6. Risks

6.1. **`findOrCreateMany` is shared with the forecast import.** The refactor into `resolveMany` must not change what the forecast import writes; its existing integration tests are the guard.

6.2. **Moving the picker and the bank requests touches forecast code.** No behaviour changes; its existing tests must pass unchanged.

6.3. **The body limit.** The default `express.json()` limit is 100 KB and 100 questions of 1000 characters can exceed it. The largest valid body is tested first, and a `413` is fixed when seen (requirements 6.6).

6.4. **The regex search scans.** See 2.6.2.

## 7. Needs Your Decision

7.0. **Draft lifecycle (resolved, requirements 6.8 to 6.12):** requirements 6.8 (who may activate and delete), 6.9 (what an import creates), 6.10 (drafts and their children) and 6.12 (which branch).

7.1. **Size of an import (requirements 6.6).** Resolved: try 100 first with the default body limit; if the largest valid body answers `413`, handle it then.

7.2. **Delete of topics and questions:** only a draft is deleted (requirements 6.4 and 6.7); a live item is paused.
