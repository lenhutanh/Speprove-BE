# Forecast Catalog: Tasks

> [requirements.md](./requirements.md), [design.md](./design.md). Branch: `feat/forecast-catalog`, from `feat/question-bank` at `f83d09b`.
> Status: **Approved** 2026-12-15.

One task at a time; stop after each for the owner to review. Write the test first and see it fail. Each test title starts with its criteria (`[AC3]`). No code comments. Do not commit without the owner's word.

- [x] 1. Baseline at `f83d09b`: `pnpm test` 444 pass, 1 skipped (66 files); `pnpm build` passes; `pnpm check` 0 lint errors, 112 warnings, Prettier fails 66 files; `pnpm deps` 0 errors, 30 warnings.
- [x] 2. ~~Lock the practice calls~~: dropped. Practice is not in use now; AC7 only asks that it compiles (checked by `pnpm build` in task 10).
- [x] 3. Model and constants (AC1), and the current forecast (AC2). `seed.ts` creates no forecast, so it needed no change. Evidence: `tests/integration/content/forecast.test.ts`.
- [x] 4. Permissions on the two import routes (AC3), with `401`, `403` and success tests. Both reuse `FORECAST:UPDATE`. Evidence: `forecast.test.ts`.
- [x] 5. Learner reads show `PUBLISHED` only (AC4); an `ARCHIVED` forecast still opens by id. Evidence: `forecast.test.ts`.
- [x] 5b. Limits (Q1, design 8): `FORECAST_LIMITS` bounds every forecast field, and the import body; model and Zod read the same constants. Evidence: `forecast.test.ts`.
- [x] 6. Bank batch methods in `TopicService` and `QuestionService` (design 5). No separate test: the import tests of task 7 cover them. Checked by hand: 51 topics and 40 questions each took 3 database calls.
- [x] 7. Import rewrite (AC5): one transaction; the forecast is one upsert on `(quarter, year)`; links are upserted on `{ forecastId, topicId }` and `{ forecastId, questionId }` (ids kept) and the unlisted ones deleted. Checked by hand: 18 MongoDB commands for 2 topics and for 100 topics × 20 questions plus 100 cue cards × 20 (593 ms), 10 for a re-import with nothing new. The order of the two small import routes now starts at 1, like the full import. The import tests of `question.test.ts` (question-bank AC10, AC18) still describe current behavior and stay. Evidence: `forecast.test.ts`, `describe('import')`.
- [x] 7b. Import body checks (design 8): at least one question per topic and per cue card, at least one topic or cue card, no duplicate inside the request; refused with `422` before any write. Evidence: `forecast.test.ts`.
- [x] 8. Thumbnail URL (AC6): `FileService.getPublicUrls` (imported through `file/public`) once per list or detail; the `populate` of the file is gone. The purpose `TOPIC_IMAGE` is renamed `FORECAST_THUMBNAIL`, uploadable by the client, and `POST /forecast` claims it. Deprecated Zod calls of the forecast folders moved to `z.enum` and `.extend`. Evidence: `forecast.test.ts`, `describe('thumbnail')`.
- [x] 9. Temporary conversion script, dry run on 2026-12-15 against the database of `.env` (Atlas, database `test`): it holds no forecast, topic or question collection, so there is nothing to convert. Nothing was written; the script was deleted.
- [x] 11. Lifecycle (AC8): update, status and delete routes; the import creates `DRAFT` and keeps an existing status. Endpoint index updated. Evidence: `forecast.test.ts`, `describe('lifecycle')`.
- [x] 12. Period edit: `PUT /forecast/:id` also changes `quarter` and `year`; the slug follows the period (`forecastPeriodSlug`), a taken period answers `409`.
- [x] 13. Part 3 links store `parentId` (AC9); `getRandomPart3Questions` matches on it; the index `{ forecastId, part }` becomes `{ forecastId, part, parentId }`.
- [x] 14. Admin list `GET /forecast/all` and draft-aware reads of the forecast and its links (AC10); `isForecastAdmin(user)` in `forecast.util.ts`, `ForecastService.assertReadable`.
- [x] 15. Add by id (AC11): both small import routes only add, with duplicate, existence, topic, cue card and limit checks; `ForecastQuestionRepository.orderStats`, `ForecastTopicService.findLinkedTopicId`, `TopicService.countExisting`.
- [x] 16. Inactive bank items hidden from learners (AC12): `onlyActive` and `hiddenTopicLinkIds` in the link list pipelines, status checks on the detail routes; the admin flag is `isForecastAdmin(user)`.
- [x] 17. Reads: `findNeighbours` (one `$facet` query) replaces the bank scans of prev and next; the Part 3 nesting looks up `parentId` instead of every link of the forecast. Explain on 100 cue cards × 20: a page of 10 cards examines 200 links on `forecastId_1_part_1_parentId_1`, no collection scan.
- [x] 18. `part` filter of the question list is `1` or `2` (`PART_KIND`); `PART_GROUP` removed. FE must send `part=2` instead of `2,3`.
- [x] 19. Review pass: create ignores `status` (always `DRAFT`); the Part 1 `forecastTopicId` rule moved to Zod (`422`); messages in `FORECAST_MESSAGES`, per-scope caps in `FORECAST_QUESTIONS_PER_SCOPE_MAX`; `ForecastService.assertExists`; the question list checks a hidden topic link without a second detail read; tests grouped by AC, the legacy-field and practice-method tests removed (AC13 limits, AC14 list and navigation added to requirements).
- [x] 20. List split (owner, 2026-12-15, with the FE cue card page): `part=2` gives `part3Count` instead of nested `childPart3`; `part=3&parentId=` lists one cue card's Part 3. Measured on 100 cue cards × 20: the old nested list took about 1.3 s for one category and 6.8 s for all; cue cards alone about 2 ms, one cue card's Part 3 about 1 ms.
- [x] 21. `parent.id` of a Part 3 detail is the cue card's forecast link id (FE cue card page breadcrumb); one read on `{ forecastId, questionId }`.
- [x] 10. Gates on 2026-12-15, against task 1: `pnpm test` 465 pass, 1 skipped (67 files; was 444), run with `--no-file-parallelism` because the disk was short; `pnpm build` passes; `pnpm check` 0 lint errors, 110 warnings (was 112), Prettier fails 63 files (was 66), none of them changed here; `pnpm deps` 0 errors, 30 warnings (same); `tsc` only the old `payos.provider.test.ts(75,74)` error.
