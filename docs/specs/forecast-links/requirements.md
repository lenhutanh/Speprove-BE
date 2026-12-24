# Forecast Links: Requirements (Backend and Frontend)

> Repositories: `speprove-be` and `speprove-fe`. Moved out of `admin-question-bank` on 2026-12-17.
> Status: **Approved on 2026-12-24** with the admin redesign and built in its branch `feat/admin-content`, in both repositories. Differences from this draft: a published forecast keeps at least one question, the import only adds, and the learning path replaces a question that was removed.

---

## 1. Problem

The forecast panels only add topics, cue cards and questions from the bank; nothing removes a link except a full re-import that replaces everything, even on a published forecast. Rule: every place that adds a link has a way to remove it, next to the list where the admin sees what is linked, and the confirm says that only the link goes; a picker only adds.

## 2. Carried-over Decision

6.10. **Resolved:** unlinking in the forecast is the third group of tasks of this spec (AC19a rule, design 2.3 and 3.6).

## 3. Carried-over Design Notes

2.2.3. The two forecast `DELETE` routes take the id of a link (the `id` that `GET /forecast-topic` and `GET /forecast-question` already answer). Removing a topic link also removes the Part 1 links under it (`forecastTopicId`); removing a Part 2 link also removes the Part 3 links under it (`parentId` = the cue card). Both routes sit under `/forecast-question` because that module already depends on `forecast-topic`, and the topic link removal must delete question links. Removing a Part 1 or Part 3 link removes that link only. The answer says how many question links went with it. Any forecast status is allowed; the frontend warns when the forecast is published.

2.3.4. **`forecast-topic` and `forecast-question`:** `ForecastTopicService.remove(id)` deletes one topic link (`404` when missing). `ForecastQuestionService.removeTopic(forecastTopicId)` and `removeQuestion(id)` run in one transaction: they read the link, remove the child question links by the rules of 2.2.3 with `hardDeleteMany`, remove the link itself (a topic link through `ForecastTopicService.remove`) and answer how many question links went. `forecast-question` already depends on `forecast-topic`, so no cycle appears. The controller and the route of `forecast-question` expose both.

3.3.6. **Forecast (third group; 6.10).** Each row of the topic list, the Part 1 question list, the cue card list and the Part 3 list of the forecast admin panels gets a remove action (`HasPermission` `FORECAST:UPDATE`) through `useConfirmAction`. The text names what goes: for a topic "Gỡ chủ đề X khỏi Forecast. N câu hỏi Part 1 của chủ đề này cũng được gỡ." (N from the loaded list), for a cue card the same with Part 3, and a warning line when the forecast is published. The pickers stay add-only. After success the forecast lists refresh (`forecastAdminKeys`, `forecastTopicKeys`, `forecastQuestionKeys`).

## 4. Carried-over Tasks

## 3. Group 3: Unlinking in the Forecast

### 3.1. Backend (`feat/forecast-links`)

- [x] 3.1.1. [BE] Placement checked: `forecast-question` already depends on `forecast-topic`, so no cycle appears.
- [x] 3.1.2. [BE] `ForecastTopicService.remove(id)`, and `ForecastQuestionService.removeTopic(forecastTopicId)` and `removeQuestion(id)` (one transaction, the cascades of design 2.2.3, `{ removedQuestions }`, `404` when missing); routes `DELETE /forecast-question/topic-links/:id` and `DELETE /forecast-question/:id` with `FORECAST:UPDATE`; unit and integration tests (a topic with Part 1 links, a cue card with Part 3 links, a single Part 1 or Part 3 link, a published forecast, `404`, `401`, `403`) (6.10).
- [x] 3.1.3. [BE] Update `03-endpoint-index.md` and the forecast catalog spec. Run `pnpm check`, `pnpm test` and `pnpm build`.

### 3.2. Frontend (`feat/admin-content`)

- [x] 3.2.1. [FE] Add the two requests and mutations (invalidating the forecast admin lists and the forecast topic and question lists) with tests.
- [x] 3.2.2. [FE] A remove action on every row of the topic list, the Part 1 list, the cue card list and the Part 3 list of the forecast admin pages, through `useConfirmAction`, with the count of links that go and a warning for a published forecast; the pickers stay add-only; tests for each list (AC19a, 6.10). An old link of a learner to a removed question says that the question left the set.
- [ ] 3.2.3. [FE] Run the frontend checks, then a manual check on a draft and on a published forecast.
