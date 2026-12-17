# Admin Vocabulary: Requirements (Backend and Frontend), parked draft

> Repositories: `speprove-be` and `speprove-fe`. Moved out of `admin-question-bank` on 2026-12-17 at the owner's request: topics and questions first, vocabulary in its own spec and branches later.
> Status: **Draft, parked.** Not approved. Before step 1 is approved, renumber the criteria (AC), re-read the code, and add the performance and security criteria of `admin-question-bank` (AC40 to AC43) for the new routes.

---

## 1. Carried-over Contract and Stories

2.1.3. **Vocabulary** (`/vocabulary`): `GET /all` (`VOCABULARY:LIST`; `search`, `questionId`, `type`, `level`, `status`), create (`VOCABULARY:CREATE`; `text`, `type`, `level`, `meaningVi`, `example`, `ipa?`, `questionIds?`), `PUT /:id` (`questionIds` replaces all the links of the word), `PUT /:id/status`, `DELETE /:id` (`VOCABULARY:DELETE`). `text` 1 to 255, `meaningVi` and `example` 1 to 500, `ipa` 1 to 100. A word is unique by `normalizedText` and `type`. Links live in the `QuestionVocabulary` collection, so one word can belong to many questions (at most 200).

3.5. As an **admin**, I want to see, add, link and unlink the words of a question, and to maintain the shared word bank, so that a word is fixed once for every question.

## 2. Carried-over Criteria

### 4.4. Vocabulary of a Question **[FE]**

- **AC16.** WHEN the admin opens "Từ vựng" on a question THEN a side panel lists every word linked to it (text, type, level, meaning, status), with loading, empty and error states.
- **AC17.** WHEN the admin adds a new word from the panel THEN the word form opens and the saved word is linked to that question.
- **AC18.** WHEN the admin picks existing words from the bank THEN a searchable, paginated picker opens. A word already linked to this question is shown locked with the label "Đã có" (so a search still finds it), the others can be ticked, and the button "Thêm (n)" links the ticked words in one request. The picker only adds; removing is done from the list (AC19).
- **AC19.** WHEN the admin looks at the words of a question THEN every row of the list has a remove action; a confirm dialog says that only the link is removed and the word stays in the bank, and the request runs after the confirm.

### 4.5. Vocabulary Bank **[FE]**

- **AC19a. [FE]** Rule: every place that adds a link has a way to remove it, next to the list where the admin sees what is linked, and the confirm says that only the link goes. A picker only adds; the list it feeds has the remove action. A word and a question are linked from both sides: from the question panel (AC17, AC18, AC19) and from the word bank (AC21a). A topic, a cue card or a question created or imported by mistake has no link to remove (its parent is fixed) and no delete endpoint, so the admin turns it off (AC7, AC13), unless the owner chooses question 6.11; a word is deleted by AC23.
- **AC20.** WHEN an admin opens `/admin/vocabularies` THEN a paginated list shows one row per word: row number and text, the Vietnamese meaning under it, small labels for type, level, number of questions that use it and status, and a row menu. Filters: search, type, level and status, in the URL.
- **AC21.** WHEN the admin adds or edits a word THEN a dialog takes text (1 to 255), type, level, Vietnamese meaning (1 to 500), example (1 to 500) and an optional IPA (1 to 100). An edit sends only the changed fields and does not change the links. A word with the same text and type shows the backend message and keeps the dialog open.
- **AC21a. [FE]** WHEN the admin opens "Câu hỏi" on a word THEN a panel lists the questions that use it (content, part, status), each with a remove action that asks for a confirm saying only the link goes, and an "Thêm câu hỏi" button opens a picker of the questions (searchable, with a part filter, paginated; a linked question is locked with "Đã có") that links the ticked ones in one request. It is the same picker component as in AC18.
- **AC22.** WHEN the admin turns a word on or off THEN a confirm dialog says what it does before the request.
- **AC23.** WHEN the admin deletes a word THEN a confirm dialog says that the word leaves every question; the request runs after the confirm.

- **AC27. [BE][FE] Words into a question.** The body is a list of words (`text`, `type`, `level`, `meaningVi`, `example`, `ipa?`, at most `VOCABULARY_IMPORT_MAX`). A word that is new is created and linked to the question; a word that already exists (same text and type) is only linked to the question, and its own fields are not overwritten; a word already linked is skipped.
- **AC32.** A word can be linked to a question, and a link removed, without sending or overwriting the other links of the word. One operation links a list of words to a question or a list of questions to a word (a pair already linked is skipped) in one transaction, and one operation removes a single link (a missing link answers `404`). Two admins editing the links of one word at once do not lose each other's change.

## 3. Carried-over Decisions

6.1. **Resolved: a side panel** (`Sheet`) for the words of a question (AC16), no detail route.

6.3. **Resolved: explicit link operations** in the backend (AC32), not the overwrite of `PUT /vocabulary/:id`.

6.5. **Resolved:** `BankPickerDialog` moves to `components/shared/`. It adds only; a linked item stays locked with its existing label "Đã có", and the remove action lives in the list that opens it.

6.6. **Resolved:** the word form edits the word only; the links go through the "Câu hỏi" panel (AC21a).

6.8. **Resolved: left out.** A filter "questions without words" would need the question module to read the vocabulary links, which breaks the dependency direction (design 1.2). The word count column shows the gap instead. A later ticket can add it with a different design.

6.7. The import is a plain list of at most 100 words per request (a constant that can change).

## 4. Carried-over Design Notes (from `admin-question-bank/design.md`)

2.3.3. **`vocabulary`:**

3.3.3. **Words of a question (`QuestionVocabularyPanel`; AC16 to AC19).** A `Sheet` with the question text as its title. The list is `GET /vocabulary/all?questionId=` (every status, paginated, a row per word with text, type, level, meaning, a status badge and a remove action). The header has "Tạo từ mới" (opens `VocabularyFormDialog`; after it saves, the page calls the link operation for the question) and "Thêm từ có sẵn" (opens `BankPickerDialog` over `GET /vocabulary/all`, linked words locked, "Thêm (n)" calls `POST /vocabulary/links`). Remove asks a `ConfirmDialog` and calls `DELETE /vocabulary/:id/questions/:questionId`.

3.3.4. **Vocabulary bank (`/admin/vocabularies`; AC20 to AC23).** The same list view pattern with the filters of AC20; the "questions" label is the length of `questionIds` and a button on the row opens `WordQuestionsPanel` (AC21a): a `Sheet` listing the questions through `GET /question?ids=` (page of the word's ids), each with a remove action, and "Thêm câu hỏi" opening the same `BankPickerDialog` over `GET /question` with a part filter. Delete uses `ConfirmDialog` and `DELETE /vocabulary/:id`.

## 5. Carried-over Tasks

## 2. Group 2: Vocabulary

### 2.1. Backend (`feat/admin-vocabulary`)

- [ ] 2.1.1. [BE] Create the branch from `main` (after group 1 is merged, or from group 1's branch if it is not). `VOCABULARY_LIMITS.IMPORT_MAX` and `LINKS_MAX` (100) in `vocabulary.constants.ts`.
- [ ] 2.1.2. [BE] `IQuestionVocabularyRepository`: `countByQuestionIds`, `addLinks` (bulk upsert with `$setOnInsert`, returns the number added), `removeLink`; `IVocabularyRepository`: `findByKeys`; with repository integration tests (AC30, AC32).
- [ ] 2.1.3. [BE] `GET /vocabulary/counts` (`VOCABULARY:LIST`, `questionIds` with `idListSchema`): service, controller, route before `/:id`; tests including `0` and the order (AC30, AC31).
- [ ] 2.1.4. [BE] `POST /vocabulary/links` (`VOCABULARY:UPDATE`): schema (both lists, the product at most `LINKS_MAX`), `VocabularyService.linkMany` (existence of both sides, one transaction, `{ linked, skipped }`), route; tests (new links, a pair already linked is skipped, a missing word or question answers `404`, over the limit answers `422`, the other links of the word are untouched) (AC17, AC18, AC21a, AC32).
- [ ] 2.1.5. [BE] `DELETE /vocabulary/:id/questions/:questionId` (`VOCABULARY:UPDATE`): `VocabularyService.unlink`, route; tests (one pair removed, others untouched, a missing link answers `404`) (AC19, AC32).
- [ ] 2.1.6. [BE] `POST /vocabulary/import` (`VOCABULARY:CREATE`): `importWordsSchema` (a list of 1 to `IMPORT_MAX`, a repeated text and type refused with its index), `VocabularyService.importWords` (question checked, one `findByKeys`, one bulk insert, links of the words not yet linked, one transaction, `{ created, linked, skipped }`, an existing word is never overwritten), route; unit and integration tests (AC27, AC28).
- [ ] 2.1.7. [BE] Update `03-endpoint-index.md` and `06-data-dictionary.md` if an answer changed. Run `pnpm check`, `pnpm test` and `pnpm build`, and compare with `main`.

### 2.2. Frontend (`feat/admin-vocabulary`)

- [ ] 2.2.1. [FE] Create the branch from `main`. Admin constants, types, schemas (`wordSchema`, `importWordsSchema`) in `features/vocabulary/` with `vocabulary.schema.test.ts` (AC21, AC27, AC37).
- [ ] 2.2.2. [FE] `vocabularyAdminApi` and the admin query hooks (lists, counts, create, update, status, delete, link, unlink, import) with their invalidations (design 3.4.1) and `vocabulary.query.test.tsx` (AC35).
- [ ] 2.2.3. [FE] Word bank: `use-vocabulary-filters.ts`, `word-row.tsx`, `vocabulary-form-dialog.tsx`, `vocabulary-list-view.tsx`, `app/[locale]/admin/vocabularies/page.tsx` with tests (AC20 to AC23).
- [ ] 2.2.4. [FE] `question-vocabulary-panel.tsx` (list, create, add from the picker, remove with its confirm) with tests (AC16 to AC19).
- [ ] 2.2.5. [FE] `word-questions-panel.tsx` (list by `ids`, remove, add from the same picker with a part filter) with tests (AC19a, AC21a).
- [ ] 2.2.6. [FE] `vocabulary-import-dialog.tsx` with its test (AC27, AC29), and compose the panel and the dialog in the questions page (row menu "Từ vựng" and "Nhập từ vựng"), without a feature importing another feature's components (design 3.1.1); the word counts on the question rows (AC30).
- [ ] 2.2.7. [FE] Enable "Từ vựng" in `admin-nav.ts`. Docs of this group. Run the frontend checks of 1.2.12.
- [ ] 2.2.8. [FE] Manual and visual check against AC16 to AC23, AC27 and AC30.
