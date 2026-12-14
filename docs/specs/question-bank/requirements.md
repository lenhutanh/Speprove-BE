# Question Bank: Requirements

> Repository: `speprove-be`. The `speprove-fe` rename to `/vocabulary` is done later.
> Branch: `feat/question-bank`, from `main` at `5f31455` (BE #85).
> Status: **Approved** 2026-12-14.

---

## 1. Goal

Make `content/topic`, `content/question` and `content/vocabulary` a question bank that an admin manages through the API, with valid data only, a vocabulary catalog shared between questions, and nothing that other data points to being lost.

## 2. Context

### 2.1. Scope of the Module

2.1.1. The bank does not read forecasts. Forecasts depend on the bank, one way, and are the next ticket (`feat/forecast-catalog`).
2.1.2. A topic groups Part 1 questions. A Part 2 question is a cue card; its Part 3 questions point to it. Published forecast lists read the same way ([onthiielts](https://onthiielts.com.vn/bo-de-du-doan-ielts-speaking-forecast-2026), [langgo](https://langgo.edu.vn/de-ielts-speaking-forecast)), so this structure stays.
2.1.3. Callers outside the three folders: `forecast` (`TopicService`, `QuestionService`), `forecast-question` (`IQuestionRepository`), `voice-room` (`QuestionService.getSummary`), `practice` (vocabulary extraction), and the `PART_KIND` / `PART2_CATEGORY` constants.

### 2.2. Current Problems

2.2.1. `Topic.status` and `Question.status` are free numbers that nothing reads; their soft delete fields are unused.
2.2.2. Spelling check uses static Hunspell dictionaries and blocks valid modern words or proper nouns.
2.2.3. `topicId` and `parentId` are not checked; the same question can be created twice.
2.2.4. The update schema accepts `part` and an unchecked `topicId`, and not `category` or `parentId`.
2.2.5. Renaming a topic keeps the old `slug`.
2.2.6. The five admin vocabulary routes check the login only. `GET /topic` and `GET /question` answer anonymous callers.
2.2.7. A vocabulary entry belongs to one question, so a shared word is typed and stored once per question. It has no pronunciation or part of speech.
2.2.8. AI vocabulary adds `PENDING` entries from learner transcripts. The source is not reliable and nobody reviews them.
2.2.9. Text fields have no length bounds in the models; no `content/public.ts` for these three; `any` in question code.

## 3. User Stories

3.1. As an **admin**, I want to create and edit topics, questions and vocabulary with clear errors, so that the bank holds only correct data.
3.2. As an **admin**, I want to enter a word once and attach it to several questions.
3.3. As an **admin**, I want to turn an entry off, and to delete a wrongly entered word.
3.4. As a **learner**, I want the words of the question I am practicing, with their pronunciation, written by a person.

## 4. Acceptance Criteria

### 4.1. Lifecycle

- **AC1.** Topic, question and vocabulary have a status `ACTIVE` or `INACTIVE`; a new entry is `ACTIVE`. The unused soft delete fields are removed.
- **AC2.** No route deletes a topic or a question. An `INACTIVE` one still resolves its content and audio wherever it is already referenced.
- **AC3.** A question is *offered* only when it is `ACTIVE`, and its topic (Part 1) or cue card (Part 3) is `ACTIVE`. Pinning a question that is not offered in a voice room answers `404`.

### 4.2. Topic and Question

- **AC4.** A topic is created or renamed with a free slug, otherwise `409` (`DUPLICATE_ENTRY`); a rename regenerates the slug.
- **AC5.** Spelling check is removed (`question-spelling.service.ts` and `nspell`/dictionary packages deleted).
- **AC6.** A `topicId` that is not a topic, or a `parentId` that is not a Part 2 question, answers `400`.
- **AC7.** The same normalized content in the same scope (topic, all cue cards, or cue card) answers `409`, also when two requests arrive together.
- **AC8.** An update can change `content`, and for Part 2 `category` and `bulletPoints`; status has its own route. `part`, `topicId` and `parentId` cannot change.
- **AC9.** Every list is paginated in the common envelope. An admin lists topics (by `status`, name) and questions (by `part`, `topicId`, `parentId`, `category`, `status`, content). Every write returns the same shape as the list.
- **AC10.** The forecast import keeps working and reuses an existing question.

### 4.3. Vocabulary

- **AC11.** Vocabulary extraction from attempts is removed; scoring is otherwise unchanged.
- **AC12.** A word has `text`, `type` (`NOUN`, `VERB`, `ADJECTIVE`, `ADVERB`, `PREPOSITION`, `CONJUNCTION`, `PHRASAL_VERB`, `PHRASE`, `IDIOM`), `level`, `meaningVi`, `example`, `status`, and optionally `ipa`.
- **AC13.** The same normalized text and type exists once (`409`).
- **AC14.** A word is attached to zero or more questions; a question has many words. An unknown `questionId` answers `400`; a repeated one is stored once.
- **AC15.** Deleting a word also deletes its links, in one transaction.
- **AC16.** `GET /vocabulary?questionId=` returns the `ACTIVE` words of that question with today's fields (`type` with the new values) plus `ipa`, paginated; `GET /vocabulary/:id/audio` behaves as before. `GET /vocabulary-suggestion/approved` and `/vocabulary-suggestion/:id/audio` answer the same until the frontend is renamed. The admin list is `GET /vocabulary/all`.

### 4.4. Access and Structure

- **AC17.** Every admin route checks the login, then its permission (`CREATE`, `UPDATE`, `LIST`, `DELETE`); without it `403` (`PERMISSION_DENIED`).
- **AC18.** Text fields have min and max bounds in a `*_LIMITS` constant used by the model and Zod.
- **AC19.** Other modules import the three features through `public.ts`; DI tokens are declared in the module; no `any` remains in the three folders.
- **AC20.** Existing data is converted by a script with a dry run; tests cover AC1 to AC19; no new lint or dependency warning; the documents are updated.

## 5. Out of Scope

| Item | Where |
| :--- | :--- |
| Forecast import that keeps ids (today it deletes and recreates `forecast-question` rows, which breaks attempt and mock test references), check that an assigned question belongs to its topic, forecast lifecycle and permissions | `feat/forecast-catalog`, next |
| `questionId` and a content snapshot on `Attempt` | practice ticket |
| Flashcards, and words a learner adds (own model, never merged into the catalog unreviewed) | later feature |
| Admin screen; `ipa` and Vietnamese labels for `type` in the frontend | frontend ticket |

## 6. Data Note

Scripts are written and tested here and run dry first. Nothing writes to a cloud database without the owner's word, and `pnpm db:seed` is never run.
