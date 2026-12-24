# Forecast Catalog: Requirements

> Repository: `speprove-be`. Branch: `feat/forecast-catalog`, from `feat/question-bank` at `f83d09b`.
> Status: **Approved** 2026-12-15.

## 1. Goal

Make the forecast content (`content/forecast`, `forecast-topic`, `forecast-question`) correct and safe: fix its model, its write routes and its import. This first part fixes what exists. New features and the read and performance work come in a later part of this spec (section 6).

## 2. Scope Rules

- Content only. Practice and mock test are not in use now: their code is not edited and their behavior is not checked. The forecast methods they call keep their name and parameters only so the repository still compiles.
- Old data and attempt history do not have to be protected. A link may be deleted.
- No new helper layer: each query is written in its repository.

## 3. Problems Fixed in This Part

Checked in the code at `f83d09b`.

| #   | Problem                                                                                                                                       | Where                                             |
| :-- | :-------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------ |
| P1  | `POST /forecast/:id/import-topics` and `POST /forecast-question/import` check login only, not a permission. Any learner can change a forecast | `forecast.route.ts`, `forecast-question.route.ts` |
| P2  | `GET /forecast` and `GET /forecast/:id` do not filter by status, so anyone sees a `draft` forecast                                            | `ForecastService.getList`, `getDetails`           |
| P3  | The import hard-deletes every link and creates them again, one item at a time, without a transaction. An error halfway leaves half a forecast | `ForecastService.importForecast`                  |
| P4  | `isDefault` decides the current forecast, with a fallback to the latest published one                                                         | model, `getCurrentActiveForecast`                 |
| P5  | Statuses are lowercase; the three models carry soft delete fields that nothing uses                                                           | models, constants                                 |
| P6  | `thumbnail` is always `null`: the mapper reads a `url` field that the file model does not have, and the list does not load the file           | `forecast.mapper.ts`                              |

## 4. User Stories

- As an admin, I want only permitted accounts to change a forecast, so that learners cannot edit content.
- As an admin, I want an import to either apply fully or not at all, so that a failed import never leaves half a forecast.
- As a learner, I want to see only published forecasts, so that I never practice unfinished content.

## 5. Acceptance Criteria

- **AC1. Model.**
  - Forecast `status` is `DRAFT`, `PUBLISHED` or `ARCHIVED`.
  - A new forecast starts as `DRAFT`; the status changes only through `PUT /forecast/:id/status` (AC8).
- **AC2. Current forecast.** `getCurrentActiveForecast` returns the `PUBLISHED` forecast with the latest `(year, quarter)`, and answers `404` when none exists.
- **AC3. Permissions.**
  - `POST /forecast/:id/import-topics` and `POST /forecast-question/import` require `FORECAST:UPDATE`.
  - A call without login answers `401`, without the permission `403`.
- **AC4. Learner reads.**
  - `GET /forecast` lists `PUBLISHED` forecasts only.
  - `GET /forecast/:id` answers `404` for a `DRAFT` forecast. An `ARCHIVED` forecast stays readable by id.
- **AC5. Import.** When an admin imports a forecast with `quarter`, `year`, `part1` and `part23`:
  - the forecast of that `(quarter, year)` is created as `DRAFT` if missing; an existing forecast keeps its status (owner, 2026-12-15: publishing is done by AC8 only);
  - topics are matched by slug, and questions by normalized content in their scope (topic for Part 1, all cue cards for Part 2, cue card for Part 3). Matches are reused; missing ones are created in the bank;
  - it only adds (owner, 2026-12-24): existing links keep their id and `order`, new ones go after the last one of their scope, and nothing is removed. Removing is done link by link (spec `forecast-links`);
  - every write runs in one transaction, so on any error nothing is written;
  - the bank is read and written in a fixed number of round trips, whatever the size of the payload, not one call per item.
- **AC6. Thumbnail.** Forecast reads return the public URL of the thumbnail file in `thumbnail`, or `null`.
- **AC8. Lifecycle** (owner, 2026-12-15).
  - `PUT /forecast/:id` (`FORECAST:UPDATE`) changes `name`, `description`, `thumbnailId` (`null` removes it), `quarter` and `year`. The slug follows the period (`ielts-speaking-forecast-q<quarter>-<year>`), not the name: a rename keeps it, a new period gets a new one; a period held by another forecast answers `409`. A new thumbnail is claimed like on create; the old one is marked deleted.
  - `PUT /forecast/:id/status` (`FORECAST:UPDATE`) allows `DRAFT → PUBLISHED`, `PUBLISHED → ARCHIVED` and `ARCHIVED → PUBLISHED`; any other change answers `400`. Publishing needs at least one question link, else `400`.
  - `DELETE /forecast/:id` (`FORECAST:DELETE`) deletes a `DRAFT` forecast with its links in one transaction and marks its thumbnail deleted; any other status answers `400`.
  - An unknown id answers `404`; no login `401`; no permission `403`.
- **AC9. Part 3 links** (owner, 2026-12-15). A Part 3 link stores `parentId`, the bank id of its cue card, set by both imports. The Part 2 list and prev and next read Part 3 links through it, on the index `{ forecastId, part, parentId }` (AC14).
- **AC10. Admin reads and drafts** (owner, 2026-12-15).
  - `GET /forecast/all` (`FORECAST:LIST`) lists forecasts of every status, filtered by `status` and `quarter`; each forecast carries its `status`.
  - `GET /forecast/:id`, `GET /forecast-topic`, `GET /forecast-topic/:id`, `GET /forecast-question` and `GET /forecast-question/:id` answer `404` for a `DRAFT` forecast unless the caller has `FORECAST:LIST`. They take an optional login for that.
  - The methods practice calls are not filtered.
- **AC11. Add by id** (owner, 2026-12-15). `POST /forecast/:id/import-topics` and `POST /forecast-question/import` only add; nothing already linked is removed or moved.
  - New items go after the last one of their scope (the forecast for topics, the topic for Part 1, the forecast for Part 2, the cue card for Part 3).
  - An empty list or a repeated id answers `422`; an id already in the forecast answers `409`; an unknown forecast, topic or topic link answers `404`; going past `FORECAST_LIMITS` answers `400`. Nothing is written when any check fails.
  - A Part 1 question must belong to the topic of the given link, and a Part 3 question needs its cue card in the forecast first (`400`).
- **AC12. Inactive bank items** (owner, 2026-12-15). For a caller without `FORECAST:LIST`, the forecast reads leave out an `INACTIVE` topic with its Part 1 questions, an `INACTIVE` question, and the Part 3 questions of an `INACTIVE` cue card; their detail routes answer `404`. A caller with `FORECAST:LIST` sees them. The methods practice calls are not filtered.
- **AC13. Limits.** Every forecast field and the import bodies are bounded by `FORECAST_LIMITS` (design 8), the same in the model and in Zod; a value outside answers `422`.
- **AC14. Question list and navigation** (owner, 2026-12-15).
  - Prev and next on a question detail stay in its scope (topic for Part 1, category for Part 2, cue card for Part 3) and skip what the caller cannot see, in one query on the link indexes.
  - `GET /forecast-question` filters by `part` `1`, `2` or `3`; any other value answers `422`. `part=2` returns the cue cards, each with `part3Count`, the number of its Part 3 questions the caller can see. `part=3` needs `parentId` (the cue card's question id, `422` without it) and returns that cue card's Part 3 questions by `order`, on `{ forecastId, part, parentId }`. No list nests Part 3 any more (`childPart3` is gone). The old values `1` and `2,3` (`PART_GROUP`) are gone.
  - The detail of a Part 3 question gives its cue card in `parent`: `id` is the cue card's link in the same forecast (`null` when the cue card is not in it), `questionId` its bank id.
- **AC7. Practice compiles.** The forecast methods practice calls (`getCurrentActiveForecast`, `getRandomTopics`, `getRandomPart1Questions`, `getRandomPart2Question`, `getRandomPart3Questions`, `getDetails`) keep their name and parameters. Only changes forced by AC1 to AC6 are made inside them. Their behavior for practice is not tested here.

## 6. Later, to Discuss After This Part

Not decided yet. Each item is discussed with the owner before it enters this spec.

| Item                                                                                                            | Why it waits |
| :-------------------------------------------------------------------------------------------------------------- | :----------- |
| Counts per forecast or category; the Part 2 and 3 tab as a cue card list with search and a category filter (FE) | Reads, FE    |

## 7. Out of Scope

| Item                                                         | Where           |
| :----------------------------------------------------------- | :-------------- |
| Attempts and the scoring pipeline (attempt by bank question) | practice ticket |
| Thumbnail upload                                             | CMS ticket      |
| Frontend                                                     | frontend ticket |

## 8. Data Note

A temporary script converts the existing data (uppercase status, remove `isDefault` and soft delete fields). It is run dry first, then applied with the owner's word, and it is not committed and not tested. `pnpm db:seed` is never run.
