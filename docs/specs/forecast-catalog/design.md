# Forecast Catalog: Design

> [requirements.md](./requirements.md). Repository: `speprove-be`.
> Status: **Approved** 2026-12-15.

This design covers requirements section 5 only. Section 6 gets its own design when it is decided.

## 1. Models and Constants (AC1)

| File                                           | Change                                                             |
| :--------------------------------------------- | :----------------------------------------------------------------- |
| `forecast/forecast.constants.ts`               | `FORECAST_STATUS` values become `DRAFT`, `PUBLISHED`, `ARCHIVED`   |
| `forecast/forecast.model.ts`                   | Remove `SOFT_DELETE_FIELDS`, `isDefault` and the `isDefault` index |
| `forecast-topic/forecast-topic.model.ts`       | Remove `SOFT_DELETE_FIELDS`                                        |
| `forecast-question/forecast-question.model.ts` | Remove `SOFT_DELETE_FIELDS`                                        |

Every place that reads `isDefault` or a lowercase status is updated: `forecast.service.ts`, `forecast.validation.ts`, `seed.ts` (edited, never run), and the tests that build forecasts.

## 2. Current Forecast (AC2)

`ForecastService.getCurrentActiveForecast` reads `findMany({ status: PUBLISHED }, { sort: { year: -1, quarter: -1 }, limit: 1 })` and drops the `isDefault` read. Same name, parameters and return value.

## 3. Permissions (AC3)

`forecast.route.ts` (`/:id/import-topics`) and `forecast-question.route.ts` (`/import`) get `authMiddleware.hasPermission('FORECAST:UPDATE')` after `isAuthorized`, as the other forecast write routes do.

## 4. Learner Reads (AC4)

- `ForecastService.getList` adds `status: PUBLISHED` to the list filter.
- `ForecastService.getDetails` answers `404` when the forecast is `DRAFT`.

## 5. Import (AC5)

`ForecastService.importForecast` runs everything in one `transactionRunner.run`; any failure leaves the forecast, its links and the bank as they were.

1. The forecast: one `updateOne` upsert on `(quarter, year)` that sets `PUBLISHED` and, only when it is new, `name` and `slug`.
2. Topics: `findOrCreateMany`, then the topic links: one `bulkWrite` upsert keyed on `{ forecastId, topicId }` (`order` from 1), one `deleteMany` of the topics not in the file, one read of the links to get the `forecastTopicId` of each Part 1 question.
3. Questions: `findOrCreateMany` for Part 1, then cue cards, then Part 3 (which needs the cue card ids).
4. Question links: one `bulkWrite` upsert keyed on `{ forecastId, questionId }` that sets `part`, `order` (from 1, inside its topic or cue card) and `forecastTopicId` for Part 1, then one `deleteMany` of the questions not in the file.

An existing link keeps its id; only `order`, `updatedAt` and `updatedBy` change. The bank is never edited: a cue card already in the bank keeps its bullets. Measured: at most 18 MongoDB commands whatever the size of the file.

The bank is reached through `TopicService.findOrCreateMany(names)` and `QuestionService.findOrCreateMany(items)`. The existing `findOrCreate` stays for single callers. Each batch method only finds and inserts, never changes an existing bank entry, and makes at most three database calls (find, one `bulkWrite` of the missing, find the created), whatever the input size. They answer in input order.

- Reads live in the repositories: `TopicRepository.findBySlugs` (`slug` has a unique index) and `QuestionRepository.findInScopes`, one `$or` with a branch per scope (a topic for Part 1, the cue cards for Part 2, a cue card for Part 3), each branch `{ part, topicId, parentId, normalizedContent: { $in } }`. Every branch matches the unique index `{ part, topicId, parentId, normalizedContent }` in full, and each `$in` holds at most 20 values (or 100 cue cards), as MongoDB advises tens of values per `$in`. These reads are bounded by the import limits, not by `findMany` and `MAX_READ`.
- Inserts use the base `bulkWrite` with `insertOne`, which fills `createdBy`. It is ordered, so an invalid row fails the whole call instead of being skipped. The base repository is not changed.
- Part 3 needs the cue card ids, so the import calls the question method for Part 1 and cue cards first, then for Part 3. The reads run inside the import transaction, which keeps them consistent with the writes.

## 6. Thumbnail (AC6)

The mapper stops reading `url`. `ForecastService` resolves the URLs of the forecasts it returns with `FileService.getPublicUrls(fileIds)`: one query per list or detail.

The file purpose `TOPIC_IMAGE` was meant for the forecast thumbnail (topics have no image), so it is renamed `FORECAST_THUMBNAIL` and added to `CLIENT_UPLOAD_PURPOSES`. The upload itself is open to any signed-in user, as for avatars; the guard is the claim: `POST /forecast` (which needs `FORECAST:CREATE`) calls `FileService.claimFiles(caller, FORECAST_THUMBNAIL, [thumbnailId])` in the same transaction as the create, so a file of another user (`404`) or of another purpose (`422`) is refused and nothing is created. An image uploaded and never claimed is removed by the file cleanup job (decided by the owner on 2026-12-15, option a).

## 6b. Lifecycle (AC8)

| Route                      | Permission        | Service                                                                                                                                                                                                  |
| :------------------------- | :---------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUT /forecast/:id`        | `FORECAST:UPDATE` | `update(userId, id, body)`: `$set` of `name`, `description`, `thumbnailId`. When the thumbnail changes, the new file is claimed and the old one marked deleted, in the same transaction as the update    |
| `PUT /forecast/:id/status` | `FORECAST:UPDATE` | `setStatus(id, { status })`: allowed moves in `FORECAST_STATUS_FLOW`; publishing counts the question links first. The write filters on the current status, so two calls at once cannot both pass (`409`) |
| `DELETE /forecast/:id`     | `FORECAST:DELETE` | `delete(id)`: only `DRAFT`; in one transaction deletes the forecast (filtered on `DRAFT`), its topic and question links, and marks the thumbnail deleted                                                 |

The import no longer publishes: a new forecast is `DRAFT` (`$setOnInsert`), an existing one keeps its status. Errors use `FORECAST_MESSAGES` and `BUSINESS_RULE_VIOLATION` (`400`).

## 7. Practice (AC7)

No practice file changes. The methods practice calls keep their name and parameters so `pnpm build` passes. No test checks practice behavior; the practice ticket owns it.

## 8. Limits (Q1, decided: limits)

`FORECAST_LIMITS` in `forecast.constants.ts` holds every bound. Where a field exists in both the model and Zod, both read the same constant.

| Constant                                                            | Value               | Model | Zod                                           |
| :------------------------------------------------------------------ | :------------------ | :---- | :-------------------------------------------- |
| `NAME_MIN`, `NAME_MAX`                                              | 1, 150              | yes   | update body                                   |
| `SLUG_MIN`, `SLUG_MAX`                                              | 1, 150              | yes   | - (server-filled)                             |
| `DESCRIPTION_MAX`                                                   | 1000                | yes   | create and update bodies                      |
| `QUARTER_MIN`, `QUARTER_MAX`                                        | 1, 3                | yes   | create, update, import bodies and list filter |
| `YEAR_MIN`, `YEARS_AHEAD_MAX`                                       | 2020, this year + 1 | yes   | create, update and import bodies              |
| `TOPICS_MAX`, `QUESTIONS_PER_TOPIC_MIN`, `QUESTIONS_PER_TOPIC_MAX`  | 100, 1, 20          | -     | import body (`part1`)                         |
| `CUE_CARDS_MAX`, `PART3_PER_CUE_CARD_MIN`, `PART3_PER_CUE_CARD_MAX` | 100, 1, 20          | -     | import body (`part23`)                        |

The import bounds keep every bank read of design 5 under `MAX_READ`. The upper bound of `year` depends on today's date: `latestForecastYear()` in the constants file computes it, and both the model validator and Zod call it. Every bound has both a floor and a ceiling; `description` is optional, so its floor is the empty string.

The import body is also refused with `422`, before anything is written, when it holds no topic and no cue card, or a duplicate inside the request: two topics with the same slug, two cue cards with the same normalized content, or the same normalized question twice in one topic or under one cue card. Duplicates use the bank's own rules (`generateSlug`, `normalizeQuestionContent`), and the error names the second entry (for example `part1.1.topicName`). The same text in two topics or under two cue cards is allowed, as in the bank.
