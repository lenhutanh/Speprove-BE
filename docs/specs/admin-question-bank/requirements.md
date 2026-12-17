# Admin Question Bank: Requirements (Backend and Frontend)

> Repositories: `speprove-be` (marked **[BE]**) and `speprove-fe` (marked **[FE]**). Branch `feat/admin-question-bank` in each, created from `main` when step 4 starts. The backend tasks come first.
> Scope: **topics and questions only.** Vocabulary moved to the spec `admin-vocabulary`, and the removal of forecast links to `forecast-links` (parked drafts, later branches).
> Builds on the question bank module (spec `question-bank/`) and on the admin shell (`feat/admin-base`: `FilterBar`, `RowActions`, `ConfirmDialog`, `StatusBadge`).
> Status: **Draft** (step 1, revised 2026-12-17 after the scope cut; section 4.9, the draft lifecycle, added the same day). Waiting for approval of section 4.9.

---

## 1. Goal

Give authorized admins screens to manage topics and questions of every part (create, edit, turn on or off), walk from a topic to its questions and from a cue card to its Part 3 questions, and fill the bank quickly by importing a JSON list of questions into the topic or cue card that is open. The backend additions are small, bounded, authorized and rate limited. Today the bank can only be filled through the API, or as a side effect of a forecast import.

## 2. Context

### 2.1. Backend Contract Today

2.1.1. **Topic** (`/topic`): list (`TOPIC:LIST`; `search`, `status`, `page`, `limit`, `sortBy`), create (`{ name }`, 1 to 150 characters, unique by slug), `PUT /:id` (the slug follows the name), `PUT /:id/status`. No delete, no `GET /:id`.

2.1.2. **Question** (`/question`): list (`QUESTION:LIST`; `search`, `part`, `topicId`, `parentId`, `category`, `status`), create by part, `PUT /:id` (`content`; for Part 2 `category` and `bulletPoints`), `PUT /:id/status`. No delete, no `GET /:id`. The answer holds `topicId` or `parentId`, not their texts. `content` is 1 to 1000 characters and unique inside its scope: the same topic for Part 1, all the cue cards for Part 2, the same cue card for Part 3. A bullet point is 1 to 300 characters, at most 10.

2.1.3. `QuestionService.findOrCreateMany` finds a question by its scope and content and creates the missing ones in one batch; the forecast import uses it. Nothing else writes questions in bulk.

2.1.4. An `INACTIVE` topic or question is hidden from learners; a topic that is off also hides its Part 1 questions in the forecast lists, without changing their own status.

### 2.2. Frontend Today

2.2.1. The admin nav has "Chủ đề" and "Câu hỏi" (routes `route.adminTopics`, `route.adminQuestions`), both `disabled`. The permission constants exist.

2.2.2. Nothing in the frontend creates, edits or turns on or off a topic or a question. `features/forecast/` only reads `GET /topic` and `GET /question` for its bank picker.

2.2.3. The admin pages of forecast and voice set the pattern: a guarded page, `PageHeader`, `FilterBar` (state in the URL), a table (voice) or cards (forecast), a form dialog, `RowActions` that hides unusable items, and a `ConfirmDialog` for every change of data. The forecast import dialog is the pattern for a JSON import.

### 2.3. How the Bank Is Structured

2.3.1. The data is a tree: **topic → Part 1 questions** and **cue card (Part 2) → Part 3 questions**. A Part 1 or Part 3 question has exactly one parent that cannot change, so there is no link between a question and its parent to add or remove; a wrong item is turned off.

2.3.2. An import comes in two kinds: from the root (a whole tree in one file, which the forecast import already does) and into an open parent (its children only). This spec adds the second kind for questions.

## 3. User Stories

3.1. As an **admin**, I want to add (as a draft), rename, activate, pause and delete draft topics so that Part 1 questions stay grouped correctly.

3.2. As an **admin**, I want to add and edit questions of every part, and turn them on or off, so that learners practise only questions that are ready.

3.3. As an **admin**, I want to jump from a topic to its questions, and from a cue card to its Part 3 questions, so that I work through the bank by its structure.

3.4. As an **admin**, I want to paste a JSON list of Part 1 questions into a topic and of Part 3 questions into a cue card so that I do not type them one by one.

## 4. Acceptance Criteria

### 4.1. Access and Navigation **[FE]**

- **AC1.** The two nav items "Chủ đề" and "Câu hỏi" are enabled and open their pages.
- **AC2.** Each page is behind `PermissionGuard` with its `LIST` permission. A control that changes data is hidden without the `CREATE` or `UPDATE` permission of its resource, and a row menu with no visible item is hidden. The backend still enforces the permissions (AC29).

### 4.2. Topics **[FE]**

- **AC3.** WHEN an admin opens `/admin/topics` THEN a paginated list shows one row per topic: row number and name, and under the name its slug, a status badge and the created date, with a row menu on the right, and with loading, empty and error (retry) states. The add button is on the row of the search box and the filter.
- **AC4.** WHEN the admin types in the search box or picks a status THEN the page asks the backend with `search` and `status`; both live in the URL with `page`.
- **AC5.** WHEN the admin adds a topic THEN a dialog takes the name (1 to 150 characters). A name already used shows the backend message and keeps the dialog open.
- **AC6.** WHEN the admin edits a topic THEN the dialog shows its name, sends only a changed name, and the save button is disabled until the form is dirty.
- **AC7.** WHEN the admin turns a topic on or off THEN a confirm dialog names the topic and says what it does (off: learners no longer see it and its Part 1 questions leave the forecast lists; the questions keep their own status) before the request.
- **AC8.** The row menu of a topic also has "Xem câu hỏi", which opens the page of that topic (AC36). There is no add or import action on the row: adding happens on the topic page, where the questions are visible.

### 4.3. Questions **[FE]**

- **AC9.** WHEN an admin opens `/admin/questions` THEN a paginated table shows the questions of one part, chosen by tabs above it (Part 1, Part 2, Part 3; Part 1 when the URL has no part). The columns follow the part:
  - Part 1: topic, status.
  - Part 2: category, number of bullet points, status.
  - Part 3: cue card, status.
- **AC10.** Filters: search on the content, topic, category and status, sent to the backend and kept in the URL together with the part and `page`. WHEN the page is opened from a topic or a cue card THEN a chip such as "Chủ đề: Hometown" shows the filter (its name is read from the rows; with no row the chip says "Chủ đề đã chọn"), and removing the chip removes it. A topic or a cue card in a filter or a form is chosen from a searchable select that asks the server (AC33).
- **AC11.** WHEN the admin adds a question THEN the dialog first asks for the part, then shows the fields of that part: Part 1 content and a topic; Part 2 content, a category and bullet points (0 to 10, each 1 to 300 characters); Part 3 content and the cue card it belongs to. The topic and the cue card are never typed as ids, and are filled and locked when the dialog opens from a topic or a cue card. Without `TOPIC:LIST` the topic select is not offered and the Part 1 choice is disabled with a short reason.
- **AC12.** WHEN the admin edits a question THEN the dialog shows its part and its topic or cue card as read-only, lets the admin change the content (and the category and bullet points of a Part 2), and sends only the changed fields.
- **AC13.** WHEN the admin turns a question on or off THEN a confirm dialog says what it does (off: learners can no longer practise it or get it in a mock test) before the request.
- **AC14.** The row menu of a cue card also has "Xem câu Part 3", which opens the page of that cue card (AC36). There is no add or import action on the row.
- **AC15.** WHEN the backend refuses a create or an edit (the same content in the same scope, a missing topic or cue card) THEN the message shows as a toast and the dialog stays open.

### 4.4. Import into an Open Parent

- **AC16. [FE]** The "Thêm câu hỏi" dialog has two tabs, "Thêm một câu" and "Nhập từ JSON" (every part, see AC46). The JSON tab takes pasted JSON or a `.json` file, offers a sample, validates the list in the browser with the same bounds as the backend, shows the number of items, and sends only after the admin confirms. A format error shows the item number and the reason; nothing is sent.
- **AC17. [BE][FE] Part 1 questions into a topic.** The body is a list of question texts (1 to 1000 characters each, at most `QUESTION_LIMITS.IMPORT_MAX`). Each text that already exists in that topic is reused, the others are created `ACTIVE`; no existing question is changed or removed.
- **AC18. [BE][FE] Part 3 questions into a cue card.** The same, into the cue card the admin opened; the target must be a Part 2 question.
- **AC19. [BE]** The import writes in one transaction: if any item is invalid or any write fails, nothing is written. The answer reports the counts (created, reused). It needs `QUESTION:CREATE`. A missing topic or cue card answers `404`; a repeated item or a list over the limit answers `422` and names the item.
- **AC20. [FE]** After an import the dialog shows the counts, the lists it affects refresh, and a failed import changes nothing on screen.

### 4.5. Backend Support for the Lists **[BE]**

- **AC21.** The admin question answers also carry `topicName` (Part 1) and `parentContent` (Part 3), read for the whole page in a fixed number of queries and without a cross-module `populate`.
- **AC22.** The existing public reads do not change. Every new list parameter is declared in the list framework and refused with `422` when it is invalid.

### 4.6. Behaviour Shared by All Screens **[FE]**

- **AC23.** Every action that changes data goes through a form dialog (its Save is the confirmation) or a `ConfirmDialog`. Row menus show only the actions that can work (hidden, not disabled).
- **AC24.** After a change, the lists it affects refresh, including the topic and question lists of the forecast bank picker. A failed request also refreshes. While a save runs, its button shows a spinner and the dialog cannot be closed.

### 4.7. Quality

- **AC25.** The pages follow the style of the forecast and voice admin pages and reuse the shared components. A component is created only when it has logic of its own.
- **AC26.** Constants (statuses, parts, categories, limits, the import maximum) are `as const` objects with a derived type, equal in both repositories; the Zod schemas of the frontend and of the backend use the same bounds, with a minimum and a maximum on every field.
- **AC27.** Each behaviour of AC3 to AC36 has a test next to its file (backend: unit and integration; frontend: schema, query, views, dialogs). New code has at least 80% coverage, duplication stays at most 3% and reliability stays A.
- **AC28.** Backend `pnpm check` and frontend `pnpm format:check`, `pnpm type-check`, `pnpm lint`, `pnpm test:coverage` and `pnpm build` pass. The source and the tests carry no code comments.

### 4.8. Permissions, Security and Performance

- **AC29. [BE] Permissions.** Every new and every changed route has an explicit permission (design 2.5). A test per route proves `401` without a token and `403` without the permission. Hiding a control in the frontend is not a control. No new route is public.
- **AC30. [BE] Abuse limits.** The import is rate limited per account (a constant, for example 10 requests a minute) and validates every field with Zod (unknown fields stripped, every text trimmed and bounded, the list has a maximum). The largest valid body is tried against the app's body limit (decision 6.6). The search is an escaped, case-insensitive match limited to one page, and every id of a body, a query or a path is validated as an ObjectId before it reaches a query.
- **AC31. [BE] Traceability.** Each import writes one log line with the account id, the target id and the counts, and no question text.
- **AC32. [BE] Query cost.** A list page and an import cost a number of queries that does not depend on the number of rows. The filters and the import lookup use an existing index, checked in the integration test with `explain` on a bank of a few thousand questions.
- **AC34. [FE] Safe display and input.** Text of a question, a topic or a bullet point is shown as plain text (no raw HTML). Ids and enum values read from the URL are validated before use, and an invalid one is ignored.
- **AC33. [FE] Request cost.** The search box waits before it asks (the shared 500 ms); the previous rows stay on screen while the next page loads; a select of topics or cue cards asks the server for at most 20 matches by the typed text, and never loads the whole bank; no request is made per row.
- **AC35. [BE] Read one.** `GET /topic/:id` (`TOPIC:LIST`) and `GET /question/:id` (`QUESTION:LIST`) answer one record in the shape of the list items (a question carries `topicName` or `parentContent`), `404` for a missing id and `422` for a malformed id. The question read costs a fixed number of queries.
- **AC36. [FE] Topic page and cue card page.** `/admin/topics/[id]` shows the topic and lists its Part 1 questions; `/admin/questions/[id]` shows the cue card and lists its Part 3 questions. Each reuses the question list (search, status, pagination from the URL, row menu) with the part and the parent fixed, and an add button that opens the question dialog (add one, or import JSON) with the parent filled and locked. The admin header shows a breadcrumb ("Dashboard › Chủ đề › Hometown") whose list link goes back to the plain list. There is no back button: the breadcrumb is the way back. A missing record shows a not-found state.

### 4.9. Draft Lifecycle **[BE][FE]**

- **AC37. [BE] A draft status.** A topic and a question have three statuses: `DRAFT`, `ACTIVE`, `INACTIVE` (labels "Bản nháp", "Hoạt động", "Tạm dừng"). WHEN an admin adds one from the admin screens (one at a time, or by import, see decision 6.9) THEN it is created as `DRAFT`. The forecast import keeps creating `ACTIVE` items, as today. Items that exist keep their status.
- **AC38. [BE] Transitions.** `DRAFT` goes to `ACTIVE`; `ACTIVE` and `INACTIVE` go to each other. Nothing goes back to `DRAFT`. Any other change answers `400`. A change needs `TOPIC:UPDATE` or `QUESTION:UPDATE`, or a permission of its own (decision 6.8).
- **AC39. [BE] A draft is never offered to a learner.** Every read that serves learners (the forecast lists, the mock test, the question summary) takes only `ACTIVE` items. The places that test for `INACTIVE` to hide or flag an item are changed to "not `ACTIVE`", so a draft is hidden too.
- **AC40. [BE] Deleting a draft.** A draft topic or question can be deleted (`DELETE /topic/:id`, `DELETE /question/:id`); an item that is `ACTIVE` or `INACTIVE` cannot (`409`). A draft cue card that still has Part 3 questions cannot be deleted (`409`). A Part 1 question cannot be created under a draft topic, so a draft topic never has questions and can be deleted without a check in another module (decision 6.10).
- **AC41. [BE] A draft is not linkable.** The forecast routes that link a topic, a cue card or a question from the bank refuse a draft (`400`), and the forecast import refuses a draft it would reuse (`400`), so a draft is never referenced. A paused item can still be linked, as today.
- **AC42. [FE] Show and filter.** The tables show the status badge "Bản nháp" for a draft, and the status filter has "Bản nháp". A new item appears as a draft.
- **AC43. [FE] Row actions by status.** A draft: Chỉnh sửa, Kích hoạt, Xoá nháp. An active item: Chỉnh sửa, Tạm dừng. A paused item: Chỉnh sửa, Kích hoạt. Kích hoạt and Xoá nháp go through a confirm dialog that says what happens; Xoá nháp names the item and says it cannot be undone.
- **AC44. [FE] Import and the bank pickers.** The import report says that the new items are drafts (or active, by decision 6.9). The forecast bank pickers list only `ACTIVE` items.
- **AC45. [BE][FE] Voice follows the same lifecycle.** A voice added from the engine catalog is created as `DRAFT` (today it is created `INACTIVE`); only a draft can be deleted; a draft is never the default and never offered to a learner; the admin voice page shows "Bản nháp" and the row actions of AC43. Existing voices keep their status.
- **AC46. [BE][FE] Cue cards by JSON.** The same `POST /question/import` takes `{ part: 2, cueCards: [{ content, category, bulletPoints? }] }` (1 to `IMPORT_MAX` cards, no card repeated after normalisation, `bulletPoints` bounded like a single card). A card that already exists is reused and keeps its category and bullets; the new ones are drafts; one transaction; the same report and rate limit. The Part 2 tab has the JSON tab like the other parts, with no parent to pick.
- **AC47. [BE][FE] Topics by JSON.** `POST /topic/import` takes `{ names }` (1 to `TOPIC_LIMITS.IMPORT_MAX` names, none repeated after the slug is made); a topic that exists is reused and keeps its status; the new ones are drafts; one transaction; `{ created, reused }`; 10 a minute per account; `TOPIC:CREATE`. The "Thêm chủ đề" dialog has the same two tabs as the question dialog ("Thêm một chủ đề", "Nhập từ JSON").

## 5. Out of Scope

5.1. Importing questions from the root of a list with no parent chosen. Topics (AC47) and cue cards (AC46) are imported, because they have no parent.

5.2. Deleting a topic or a question that is `ACTIVE` or `INACTIVE`, and changing the part, the topic or the cue card of a question. Only a draft can be deleted (AC40); a wrong live item is turned off (6.4).

5.3. **Vocabulary** (the word bank, the words of a question, links, the word import, word counts): spec `admin-vocabulary`, later.

5.4. **Removing a topic, a cue card or a question from a forecast**, and the overwrite and the missing report of the forecast import: spec `forecast-links`, later.

5.5. Counts of children (questions of a topic, Part 3 questions of a cue card) on the rows, and any `GET /:id`. The topic module cannot call the question module, so a count would need its own batched request; "Xem câu hỏi" already opens the children.

5.6. Showing which forecasts use a topic or a question; playing audio in the admin screens; bulk actions on several rows; sorting by a column other than the backend default.

5.7. Translating the admin screens: the other admin pages write Vietnamese text in the components.

5.8. Any change of what learners see.

## 6. Decisions

6.1. **Resolved:** the frontend requests for topics and questions move to `features/question-bank/`, and the forecast picker imports them (no change of behaviour).

6.2. **Resolved:** a plain list for the import, at most `IMPORT_MAX` questions per request (a constant that can change).

6.3. **Resolved:** parent names are added to the question list; counts of children are left out (5.5).

6.4. **Resolved (revised by 6.7): a live item is only turned off; only a draft is deleted.** Deleting a topic or a question would need a check across four modules (forecast links, attempts and sessions, vocabulary links, child questions), which breaks the module dependency direction unless each module registers a usage check. That is a design of its own and a later ticket.

6.5. **Resolved:** one pair of branches for this spec; `admin-vocabulary` and `forecast-links` follow.

6.6. **Resolved: try first.** `IMPORT_MAX` is 100 and the app's body limit is not changed. The integration test sends the largest valid body (100 questions of 1000 characters) and its result is recorded. If the app answers `413`, the limit is handled then (a lower maximum or a raised limit on this route), as a fix of this ticket.

6.7. **Resolved: add a draft status for topics and questions**, to keep junk data out and to make a wrong item deletable before it is used. The names are `DRAFT`, `ACTIVE`, `INACTIVE` with the labels "Bản nháp", "Hoạt động", "Tạm dừng"; `ACTIVE` and `INACTIVE` keep their values, so no data is migrated.

6.8. **Resolved: who may activate and delete.** The same `UPDATE` permission as today, so the creator can also activate. Option: a new permission (for example `QUESTION:PUBLISH`) so that a second person reviews; it adds a permission to the seed and to the group screens.

6.9. **Resolved: what an import creates.** Drafts, plus an "Kích hoạt" action on the page of the parent for all the drafts of that parent at once. Option: active items, as today.

6.10. **Resolved: drafts and their children.** No Part 1 question under a draft topic (so a draft topic is always empty and safe to delete); a Part 3 question may be added under a draft cue card, and a draft cue card is deleted only when it has no Part 3 questions. Option: let a draft topic have draft questions and delete them together, which needs the topic module to ask the question module and breaks the module direction.

6.11. **Resolved: voice joins the draft lifecycle** (your message of 2026-12-17). It changes merged voice code and tests.

6.12. **Resolved: inside this branch** (`feat/admin-question-bank`), because topics and questions are its subject. The voice part edits merged voice code and is the last group of tasks (3.9), so it can be split off if the branch gets too large.
