# Voice List Filter: Design

> [requirements.md](./requirements.md). Branch: `feat/voice-list-filter`.
> Status: **Approved** 2026-12-17.

---

## 1. Overview

1.1. `listAll` gets the same signature shape as `list`: `listAll(config, query = {}, where = {}, populate?)`. It builds its filter with `listFilter`, so search, filters and the check of unknown keys live in one place (AC6). The alternative, composing the condition in `VoiceService` with `searchCondition`, was rejected because it copies the logic of `listFilter` and skips its check.

1.2. The admin route gets its own list, `VOICE_ADMIN_LIST`, so the learner list `VOICE_LIST` keeps no search or filter (AC5).

## 2. Changes by File

| File                                                                                 | Change                                                                                                                                                                                                                 |
| :----------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/core/persistence/base.repository.ts`, `base.repository.interface.ts`            | `listAll(config, query = {}, where = {}, populate?)`; the filter comes from `listFilter(config, query, where)` (AC6)                                                                                                   |
| `src/modules/content/voice/voice.validation.ts`                                      | `VOICE_ADMIN_LIST`: `pagination: 'none'`, `cap: 100`, `searchable: ['name', 'voiceCode']`, `filters: { locale, gender }`, default sort by `name`; `voiceListQuerySchema = VOICE_ADMIN_LIST.requestSchema` (AC1 to AC3) |
| `src/modules/content/voice/voice.route.ts`                                           | `GET /all` adds `validateMiddleware(voiceListQuerySchema)`                                                                                                                                                             |
| `src/modules/content/voice/voice.controller.ts`, `voice.service.ts`, `voice.type.ts` | `listAll(query)` passes `req.validated.query` to `listAll(VOICE_ADMIN_LIST, query)`; `VoiceListQueryType`                                                                                                              |
| `src/modules/content/voice/voice.service.ts`                                         | The two other `listAll(VOICE_LIST ...)` calls keep their meaning; the one with a `where` becomes `listAll(VOICE_LIST, {}, { status: ACTIVE })`                                                                         |
| `src/modules/billing/package/credit-package.service.ts`                              | `listAll(CREDIT_PACKAGE_LIST, {}, { isActive: true })`                                                                                                                                                                 |
| `docs/08-integration-contracts/03-endpoint-index.md`, `01-api-conventions.md`        | The parameters of `GET /voice/all`; a list with no pagination may declare `search` and filters                                                                                                                         |

2.1. `locale` is a string trimmed and bounded by `VOICE_LIMITS.LOCALE_MIN` and `LOCALE_MAX`; `gender` is `z.enum(VOICE_GENDER)`. Both are optional.

## 3. Data Flow

3.1. `GET /voice/all?search=ar&locale=en-US&gender=FEMALE` → `validateMiddleware` → `VoiceController.listAll` → `VoiceService.listAll(query)` → `voiceRepository.listAll(VOICE_ADMIN_LIST, query)` → `{ $and: [{ locale }, { gender }, { $or: [name, voiceCode regex] }, {}] }`, sorted by `name`, at most 101 rows read, `Error` above the cap.

## 4. Error Handling and Edge Cases

| Case                                       | Behaviour                                      |
| :----------------------------------------- | :--------------------------------------------- |
| `gender=NEUTRAL`                           | `422`                                          |
| `locale` over the bound                    | `422`                                          |
| `search=a.b`                               | Literal match (the framework escapes the text) |
| Unknown key (`status=ACTIVE`)              | Dropped by the schema                          |
| Filters match nothing                      | `data: []`, `200`                              |
| A caller passes a key that is not a filter | `Error` from `listFilter`                      |

## 5. Risks

5.1. `listAll` changes its second parameter from `where` to `query`. TypeScript flags a caller that was not updated (the two callers with a `where` are updated here), and the integration tests of the persistence layer and the voice module cover the rest.
