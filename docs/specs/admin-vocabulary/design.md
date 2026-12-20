# Admin Vocabulary: Design

> Implements [requirements.md](./requirements.md). Step 2. Status: **Approved** (2026-12-20).

---

## 1. Overview

1.1. Extend the existing `vocabulary` module with explicit link operations, for the admin screens (frontend design: `speprove-fe/docs/specs/admin-vocabulary/design.md`).

1.2. Dependency direction stays `vocabulary → question`. The `question` module does not learn about vocabulary, so word counts and "questions of a word" are served by `vocabulary` routes.

1.3. Alternative not taken: `GET /question?ids=` for the questions of a word. A word can have 200 questions, which makes a long URL and leaves search and paging to the client's id list.

## 2. Backend (`speprove-be`)

### 2.1. Endpoints (all under `/vocabulary`, all authorized)

| Method and path                     | Permission                         | Request                                                                      | Answer                                              | AC             |
| :---------------------------------- | :--------------------------------- | :--------------------------------------------------------------------------- | :-------------------------------------------------- | :------------- |
| `GET /counts`                       | `VOCABULARY:LIST`                  | `questionIds` (comma list, 1 to 100)                                         | `{ questionId, count }[]`, one per id, `0` included | 14             |
| `GET /:id`                          | `VOCABULARY:LIST`                  |                                                                              | `VocabularyResponseDto`                             | 15             |
| `GET /:id/questions`                | `VOCABULARY:LIST`, `QUESTION:LIST` | `page`, `limit`, `search`, `part`, `status`                                  | page of `QuestionResponseDto`                       | 15             |
| `POST /links`                       | `VOCABULARY:UPDATE`                | `{ vocabularyIds[], questionIds[] }`, 1 to 100 each, one of them of length 1 | `{ linked, skipped }`                               | 11, 12, 16, 20 |
| `DELETE /:id/questions/:questionId` | `VOCABULARY:UPDATE`                |                                                                              | no data                                             | 13, 15, 21     |
| `POST /import`                      | `VOCABULARY:CREATE`                | `{ questionId?, words[] }`, 1 to 100 words                                   | `{ created, linked, skipped }`                      | 17 to 19       |

2.1.1. `ipa` is replaced by `ipaUs` and `ipaUk` (AC29). `PUT /:id` removes a sound sent as `""` (`$unset`) (AC6). Its `questionIds` behaviour is unchanged; the admin screens do not send it.

2.1.2. `/counts`, `/links` and `/import` are declared before `/:id`. `GET /` and `GET /:id/audio` stay public; their answers only gain `cefr` (AC26).

2.1.3. `/import` is rate limited per account (10 a minute), as `question/import` is.

2.1.4. CEFR (AC24, AC25): create, update and import take `cefr` instead of `level`; `GET /all` filters by `cefr` instead of `level`; `GET /` still filters by `level`.

### 2.2. Module Changes

2.2.1. `vocabulary.constants.ts`: `IMPORT_MAX: 100`, `LINKS_MAX: 100`, the import rate.

2.2.2. `IQuestionVocabularyRepository`: `countByQuestionIds` (one aggregation), `addLinks` (reads the existing pairs, bulk inserts the missing ones, returns the number inserted), `removeLink`. `IVocabularyRepository`: `findByKeys` (`$or` of `normalizedText` and `type`).

2.2.3. `VocabularyService`:

- `link`: all words and all questions must exist, else `404`; then in one transaction, reject if a word would pass 200 questions, and insert the missing pairs.
- `unlink`: `404` when the pair does not exist.
- `importWords`: with a `questionId`, check the question; then in one transaction: `findByKeys`, insert the missing words and, with a `questionId`, `addLinks`. An existing word is not written. `skipped` counts words already linked, or without a `questionId` the words already in the bank. Logs one line with account id, question id and counts.
- `getQuestions`: take the linked ids and call `QuestionService`.

2.2.4. `QuestionService.listByIds(ids, query)` (new), with `QuestionRepository.listByQuery` taking an optional id restriction. It reuses the existing list config and `withContext`. A draft question is never linkable (`countLinkable`), so link and import answer `404` for it.

2.2.5. Model: `ipa` is replaced by `ipaUs` and `ipaUk`; validation puts each between slashes (`formatIpa`). `Vocabulary.cefr`, an enum, not required in the schema so that old words stay valid; the validation requires it on create and import. `level` stays stored and is set by the service from `cefr` on every write that carries one. No index change: `{ questionId, vocabularyId }` (unique) and `{ vocabularyId }` cover the new queries (AC22).

2.2.6. Docs: `08-integration-contracts/03-endpoint-index.md`, `03-architecture/06-data-dictionary.md`, `layout-and-index.md`.

### 2.3. Dependencies

2.3.1. From `core`: errors, logging, HTTP helpers, middlewares, persistence and validators. Nothing in `core` imports this module.

2.3.2. From `question`: `QuestionService` and `QuestionResponseDto`, plus `QUESTION_PERMISSION` (route) and the `QUESTION_LIST` filter definition (validation of `GET /:id/questions`). From `voice`: `VoiceService`. Neither module imports `vocabulary`.

## 3. Data Flow: Import

1. The client sends `POST /vocabulary/import { questionId?, words }`.
2. Rate limit, permission, Zod.
3. In one transaction the service creates the missing words and, with a `questionId`, checks the question and creates the missing links.
4. The answer reports the counts.

## 4. Errors and Edge Cases

| Case                                                 | Behaviour                                           |
| :--------------------------------------------------- | :-------------------------------------------------- |
| Same text and type on create or edit                 | `409`, dialog stays open                            |
| Word repeated inside one import                      | `422` with its index                                |
| Missing or draft question, missing word              | `404`, nothing written                              |
| More than 200 questions on one word                  | refused with a business rule error, nothing written |
| Another admin creates the same word during an import | `409`, nothing written; retry succeeds              |
| Unknown id on a sub-page                             | not-found state                                     |

## 5. Risks

5.1. Two link requests at the same moment can pass the 200 cap together. Accepted: the cap is a safety bound.

5.2. No migration script. Words made before this have no `cefr` until an admin edits them (AC27); they keep their `level`, so learners see them as before. The frontend needs the backend merged and deployed first.

5.3. `ipa` became `ipaUs` and `ipaUk` with no migration script. A stored `ipa` is no longer read; rename it once per database: `db.vocabularies.updateMany({ ipa: { $exists: true } }, { $rename: { ipa: 'ipaUs' } })`. The public answer of `GET /` changes the same way, so the two repositories deploy together.
