# Admin Vocabulary: Tasks

> Implements [design.md](./design.md). Frontend tasks (7 to 13): `speprove-fe/docs/specs/admin-vocabulary/tasks.md`. Baseline on `main` (2026-12-20): BE `pnpm test` 771 passed and 1 skipped, `pnpm build` passes, `pnpm lint` 85 warnings, `prettier --check` already fails on 71 files.

## Backend

- [x] 1. [BE] Tests of the new behaviour in `tests/integration/content/vocabulary.test.ts`, seen failing (AC6, AC14, AC15, AC18 to AC22, AC24, AC25).
- [x] 2. [BE] `cefr` with the derived `level`, and clearing the IPA: constants, model, validation, DTO, mapper, service (AC6, AC24, AC25).
- [x] 3. [BE] Links: repositories, `POST /links`, `DELETE /:id/questions/:questionId`, `GET /counts`, `GET /:id` (AC14, AC20, AC21).
- [x] 4. [BE] `GET /:id/questions` with `QuestionService.listByIds` (AC15).
- [x] 5. [BE] `POST /import` with its rate limit (AC17 to AC19).
- [x] 6. [BE] Endpoint index, data dictionary, `layout-and-index.md`; `pnpm test`, `pnpm build`, lint and format of the touched files.
- [x] 14. [BE] Changes asked during review: `questionId` optional on import (AC19), `ipaUs` and `ipaUk` (AC29).
