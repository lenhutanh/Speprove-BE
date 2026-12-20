# Admin Vocabulary: Requirements (Backend)

> Repository: `speprove-be`. Branch: `feat/admin-vocabulary`. This spec holds the API contract; the screens are in `speprove-fe/docs/specs/admin-vocabulary/`. AC numbers are shared by both, so this file skips the frontend ones.
> Status: **Approved** (rewritten 2026-12-20 from the parked draft, against the code after `admin-question-bank`). Step 1 approved.
> The design notes and tasks of the parked draft are in git history (commit `7595a5b`) and are reused in steps 2 and 3.

---

## 1. Goal

Give authorized admins screens to maintain the shared word bank and the words of each question, so that learners see useful vocabulary on a question without anyone calling the API by hand.

## 2. Context

2.1. The `vocabulary` module already has: admin list (`GET /vocabulary/all`: `search`, `questionId`, `type`, `level`, `status`), create, `PUT /:id` (`questionIds` replaces all links of the word), `PUT /:id/status`, `DELETE /:id`. Permissions `VOCABULARY:LIST/CREATE/UPDATE/DELETE` exist.

2.2. A word is unique by normalized text and type. Its statuses are `ACTIVE` and `INACTIVE`. One word can belong to many questions (at most 200).

2.3. A draft question cannot be linked to a word.

2.4. Missing in the backend: linking and unlinking one pair without overwriting the other links, a bulk word import, word counts per question, and reading questions by a list of ids.

## 3. Acceptance Criteria

### 3.1. Words and Counts

- **AC6.** An empty `ipaUs` or `ipaUk` on an update removes that sound.
- **AC14.** The word counts of a page of questions are read in one request.

### 3.2. Import

- **AC18.** A new word is created and linked; an existing word (same text and type) is only linked and its fields are not overwritten; an already linked word is skipped. The answer reports `{ created, linked, skipped }`.
- **AC19.** `questionId` is optional: without it the words only go to the bank, and `skipped` counts the words already there. One transaction, 1 to 100 words, no word repeated in the list (`422` with its index), `404` for a missing question, 10 requests a minute per account, one log line without word text.

### 3.3. Links

- **AC20.** Linking takes several words for one question, or several questions for one word, in one transaction, skips existing pairs and leaves all other links untouched. A missing word or question answers `404`; more than 200 questions on a word is refused.
- **AC21.** Removing one pair leaves all other links untouched; a missing link answers `404`.

### 3.4. CEFR Level

- **AC24.** A word stores `cefr` (`A1`, `A2`, `B1`, `B2`, `C1`, `C2`), required when a word is created or imported. The server derives `level` from it (A1 and A2 `BASIC`, B1 and B2 `INTERMEDIATE`, C1 and C2 `ADVANCED`); no request sets `level`.
- **AC25.** The admin list filters by `cefr`; the learner list keeps filtering by `level`.

### 3.5. Quality and Security

- **AC22.** Every new route has an explicit permission, tested for `401` and `403`. Every input is validated with Zod with bounds. The number of queries of a list, a count or an import does not depend on the number of rows.
- **AC23.** Each criterion has a test. `pnpm check`, `pnpm test`, `pnpm build` show no new failure compared with `main`. The endpoint index is updated.

### 3.6. Sounds

- **AC29.** A word has two optional sounds, `ipaUs` and `ipaUk`, each stored between slashes; an empty one on an update removes it.

## 4. Out of Scope

4.1. A filter for questions without words (it would break the module dependency direction; the count of AC14 shows the gap).

4.2. Generating words or meanings with AI, and audio in the admin screens.

4.3. Word sets and themes.

4.4. Any change of what learners see other than AC26 and AC30 (frontend).

4.5. Filling `cefr` automatically, for new or existing words.

## 5. Decisions (2026-12-20)

5.1. Words have no draft status; they stay `ACTIVE` / `INACTIVE`.

5.2. A draft question still cannot have words, so "Xem từ vựng" is hidden on a draft.

5.3. The JSON import is part of this spec.

5.4. No screen has a sort control; lists show the newest first.

5.5. The level of a word is stored as its CEFR code. The admin takes it from a published word list (Cambridge English Vocabulary Profile or Oxford 3000/5000); for a phrase or an idiom with no label, it is the admin's judgement.

5.6. A word has one spelling, written the American way (`organize`, `color`); there is no field for a British spelling, so the two spellings of a word are two different words to the system.
