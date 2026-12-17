# Voice List Filter: Tasks

> [requirements.md](./requirements.md), [design.md](./design.md). Branch: `feat/voice-list-filter`, from `main`.
> Status: **Approved** 2026-12-17.

Write the test first and see it fail. Each test title starts with its criteria (`[AC1]`). No code comments. Do not commit unless the owner asks.

- [x] 1. `base.repository.ts` and its interface: `listAll(config, query, where, populate)`; update `credit-package.service.ts` and `voice.service.ts` callers. Tests in `tests/integration/persistence/list.test.ts`: a catalog list with `searchable` and `filters` searches literally, combines filters, refuses an undeclared key, and still stops at its cap (AC1, AC2, AC6).
- [x] 2. `voice.validation.ts`, `voice.type.ts`: `VOICE_ADMIN_LIST` and `voiceListQuerySchema`. Tests in `voice.validation.test.ts`: accepts search, locale and gender; refuses a bad gender and a long locale; drops unknown keys; an empty query parses to `{}` (AC3, AC4).
- [x] 3. `voice.route.ts`, `voice.controller.ts`, `voice.service.ts`: the admin route validates and passes the query. Tests in `voice.service.test.ts` (the query reaches the repository, the learner list is unchanged) and `tests/integration/content/voice.test.ts` (search, locale, gender, combined, no match, `422`) (AC1 to AC5).
- [x] 4. Docs: `03-endpoint-index.md` (parameters of `GET /voice/all`) and `01-api-conventions.md` (a list with no pagination may declare `search` and filters); the index of `layout-and-index.md` lists no individual spec, so nothing to register (AC7).
- [x] 5. `pnpm test`, `pnpm build`, `pnpm check`: no new failure against the baseline of `main` (AC5, AC7).

Evidence: `pnpm test` 510 passed, 1 skipped (66 files, 1 skipped); `pnpm build` passes; `tsc --noEmit` reports only `payos.provider.test.ts` (already on `main`); ESLint and Prettier are clean on every file this branch edits (the three docs it edits already failed Prettier on `main` and were not reformatted). The integration tests need `TMPDIR` on a disk with 500 MB free.
