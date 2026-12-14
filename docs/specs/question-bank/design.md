# Question Bank: Design

> Requirements: [requirements.md](./requirements.md). Branch: `feat/question-bank`.
> Status: **Approved** 2026-12-14.

---

## 1. Overview

1.1. The change is made in place in `modules/content`, following `content/voice`: status strings, `*_LIMITS`, `*_PERMISSION` constants, a throwaway conversion script.
1.2. Considered and rejected: a `QuestionSet` model (a cue card has no data beyond its Part 2 question), a separate `CueCard` model (attempts, forecasts, vocabulary and audio would need two kinds of target), an array of `questionIds` on a word (the owner prefers a link collection).

## 2. Models

```
Topic              { name, slug, status }                                unique: slug
Question           { part, content, normalizedContent, status }          unique: { part, topicId, parentId, normalizedContent }
  Part 1           + topicId
  Part 2           + category, bulletPoints[]
  Part 3           + parentId
Vocabulary         { text, normalizedText, type, ipa?,
                     level, meaningVi, example, status }                 unique: { normalizedText, type }
QuestionVocabulary { questionId, vocabularyId }                          unique: { questionId, vocabularyId }; index: { vocabularyId }
```

2.1. `VocabularySuggestion` is renamed to `Vocabulary` (files, class, constants, collection). The URL becomes `/vocabulary`. The frontend is renamed later, so `GET /vocabulary-suggestion/approved` and `/vocabulary-suggestion/:id/audio` keep answering until then. The two lists follow `voice`: `/` for learners, `/all` for admins.
2.2. `TOPIC_STATUS`, `QUESTION_STATUS`, `VOCABULARY_STATUS`: `ACTIVE`, `INACTIVE`. `VOCABULARY_TYPE`: `NOUN`, `VERB`, `ADJECTIVE`, `ADVERB`, `PREPOSITION`, `CONJUNCTION`, `PHRASAL_VERB`, `PHRASE`, `IDIOM` (word classes as dictionaries name them, plus the two kinds of multi-word entry). `level` and `category` keep their lowercase values. `level` stays at three values, chosen from the CEFR label of a dictionary: A1-A2 `basic`, B1-B2 `intermediate`, C1-C2 `advanced`. No CEFR field is stored. The frontend prints `type` as it is and compares no value.
2.3. Removed: soft delete fields, `source`, `occurrenceCount`, `lastOccurredAt`, the single-field index on `Question.part`.
| Field | Min | Max |
| :--- | :--- | :--- |
| topic `name` | 1 | 150 |
| question `content` | 1 | 1000 |
| one bullet point | 1 | 300 |
| bullet points per question | 0 | 10 |
| vocabulary `text` | 1 | 255 |
| vocabulary `meaningVi`, `example` | 1 | 500 |
| vocabulary `ipa` | 1 | 100 |
| `questionIds` of one word | 0 | 200 |

2.5. `importForecastSchema` uses the same bounds, so an import does not fail halfway.

## 3. Endpoints

| Method and path | Permission | Request | Response |
| :--- | :--- | :--- | :--- |
| `POST /topic` | `TOPIC:CREATE` | `{ name }` | topic |
| `GET /topic` | `TOPIC:LIST` | `status?` | paged topics |
| `PUT /topic/:id` | `TOPIC:UPDATE` | `{ name }` | topic |
| `PUT /topic/:id/status` | `TOPIC:UPDATE` | `{ status }` | topic |
| `POST /question` | `QUESTION:CREATE` | union by `part` | question |
| `GET /question` | `QUESTION:LIST` | `part?`, `topicId?`, `parentId?`, `category?`, `status?` | paged questions |
| `PUT /question/:id` | `QUESTION:UPDATE` | `{ content?, category?, bulletPoints? }` | question |
| `PUT /question/:id/status` | `QUESTION:UPDATE` | `{ status }` | question |
| `GET /question/:id/audio` | public | unchanged | unchanged |
| `POST /vocabulary` | `VOCABULARY:CREATE` | word fields, `questionIds?` | word with `questionIds` |
| `GET /vocabulary/all` | `VOCABULARY:LIST` | `questionId?`, `type?`, `level?`, `status?` | paged words with `questionIds` |
| `PUT /vocabulary/:id` | `VOCABULARY:UPDATE` | any word field, `questionIds?` (replaces the links) | word with `questionIds` |
| `PUT /vocabulary/:id/status` | `VOCABULARY:UPDATE` | `{ status }` | word |
| `DELETE /vocabulary/:id` | `VOCABULARY:DELETE` | - | no data |
| `GET /vocabulary` | public | `questionId`, `level?`, `page?`, `limit?` | paged, plus `ipa` |
| `GET /vocabulary/:id/audio` | public | unchanged | unchanged |

3.1. `PUT /:id/approve` and `/:id/hide` are removed; `PUT /:id/status` does it, as for a voice.
3.2. An empty `PUT` answers `422` (Zod `.refine`). Unknown fields are stripped. Public routes say so in a comment.
3.3. `DELETE` has no caller in the frontend (API conventions 7.2); the owner wants it for wrongly entered words.
3.4. Every list is declared with `defineList` (offset, default 12, at most 100) and answered with `ResponseTransformer.page`. The approved list was cut at `limit` with no way to page; the paged envelope keeps `data` as the array, so the frontend does not change. A create answers `201`.

## 4. Service Rules

4.1. **Topic.** The slug comes from `generateSlug`; the unique index covers a race.
4.2. **Question.** `content` is stored trimmed with single spaces; `normalizedContent` is its lowercase form. `create`, `update` and `findOrCreate` set it. The service checks for a duplicate first, the unique index catches a race. Spelling check is removed.
4.3. **Offered.** `getSummary` answers `404` when the question is not offered (AC3). Audio and the reads of forecasts, attempts and mock tests ignore the status.
4.4. **Vocabulary.** Writing a word and its links is one transaction. `questionIds` are checked to exist and de-duplicated. The approved list and the `questionId` filter go from `QuestionVocabulary` to `Vocabulary` in the repository, newest word first.
4.5. **Delete.** Links and word in one transaction. A flashcard feature must later refuse (`409`) to delete a saved word.
4.6. **Forced change in `forecast`.** A create no longer takes a `status` (a new entry is `ACTIVE`), so `importForecast` stops sending one; the import bounds are those of 2.5.

## 5. Removal of AI Vocabulary

5.1. Delete `practice/jobs/vocabulary-extraction.service.ts` and `practice/adapters/vocabulary-extractor/`, the call in `assessment/speaking-analysis.service.ts`, `SpeakingProducer.extractVocabulary`, the consumer case, `ExtractVocabularyJobData`, `JOB_NAME.SPEAKING.EXTRACT_VOCABULARY` and `upsertExtractedSuggestion`.
5.2. A job of this name left in Redis fails with `Unknown job`; scoring is not affected.

## 6. Boundaries

6.1. `content/public.ts` exports `QuestionService`, `QuestionSummaryDto`, `PART_KIND`, `PART2_CATEGORY`.
6.2. Repository tokens move to `TOPIC_TOKENS`, `QUESTION_TOKENS`, `VOCABULARY_TOKENS`.
6.3. Exported service and repository methods declare their return type; methods are named as in `voice`: `createNew`, `getList`, `update`, `setStatus`, `remove`; `Part23CategoryValue` becomes `Part2Category`.

6.4. Layout: one folder per entity, files by role, as `voice`. Controllers are `@singleton()`, messages and permissions are constants.

```
content/
  public.ts
  topic/        topic.{constants,model,repository,service,controller,route,validation,dto,mapper,type,di}.ts
  question/     question.*
  vocabulary/   vocabulary.* and question-vocabulary.{model,repository,repository.interface}.ts
  voice/        unchanged
  forecast*/    only the forced changes of 4.6; cleaned in feat/forecast-catalog
```

## 7. Data Conversion

`src/scripts/convert-question-bank.ts`, native collections, dry run unless `--apply`, safe to run twice. `topics`, `questions`, `vocabularysuggestions`, `permissions`, `groups` are exported before `--apply`.

1. Topic and question `status`: `1` to `ACTIVE`, other numbers to `INACTIVE`; unset soft delete fields.
2. Questions: fill `normalizedContent`; **report duplicates** in the same scope. The unique index is created only when there is none.
3. Vocabulary: skip (do not copy) rows with `source: 'llm'` and `status: 'pending'`. Copy the rest to `vocabularies`, one row per `{ normalizedText, type }`, with a `QuestionVocabulary` link per source row. Old `phrase` and `idiom` become `PHRASE` and `IDIOM`. An old `word` has no word class: the dry run lists these words, the owner gives each a type in a file the script reads, and `--apply` refuses while one is missing. `approved` becomes `ACTIVE`, `pending` and `hidden` become `INACTIVE`. When rows merge, the `ACTIVE`, then newest, row wins, and differing meanings or levels are reported.
4. `vocabularysuggestions` is kept until the owner has checked, then dropped by hand.
5. Permissions: `TOPIC:VIEW:ALL` and `QUESTION:VIEW:ALL` to `*:LIST`; add the `VOCABULARY` group and four codes, given to the Admin group. `seed.ts` matches.
6. Indexes are synced for `Question`, `Vocabulary` and `QuestionVocabulary` only.

## 8. Risks

| Risk | Handling |
| :--- | :--- |
| New code against old statuses shows nothing | Run section 7 right after deploy |
| Duplicate questions block the unique index | The owner decides from the report |
| Old data longer than the new bounds fails on its next write | Accepted; the admin shortens it |
| A topic rename, then a forecast import with the old name, creates a second topic | Accepted here; `feat/forecast-catalog` imports by id |
| A wrong `topicId` or `parentId` cannot be edited | Turn the question off and create it again |
| Two meanings with the same text and type cannot both exist | Accepted; write both in `meaningVi` |
