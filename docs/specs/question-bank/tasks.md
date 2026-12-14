# Question Bank: Tasks

> [requirements.md](./requirements.md), [design.md](./design.md). Branch: `feat/question-bank`, from `main` at `5f31455`.
> Status: **Approved** 2026-12-14.

Write the test first and see it fail, then the change; before changing behavior that stays, test the current behavior. Each test title starts with its criteria (`[AC7]`), and each route that needs a permission has a success, validation, `401` and `403` case. Do not commit without the owner's word; no attribution trailer.

- [x] 1. Baseline at `5f31455`: `pnpm test` 422 pass, 1 skipped (`TMPDIR` on a disk with free space); `pnpm build` passes; `pnpm check` 0 lint errors, 125 warnings, Prettier fails 62 files; `pnpm deps` 0 errors, 38 warnings.
- [x] 2. Remove AI vocabulary (design 5) (AC11).
- [x] 3. Topic and question: status, bounds, soft delete removal, `forecast` import values (AC1, AC10, AC18).
- [x] 4. Topic: slug on rename, duplicate `409`, `status` filter, mapped update response (AC4, AC9).
- [x] 5. Question create: remove spelling check, check references, `normalizedContent`, duplicate and unique index (AC5 to AC7, AC10).
- [x] 6. Question update and list: allowed fields only, saved through the discriminator model, new filters, `ResponseTransformer.page` (today the question list is nested in `data.data`), `201` on create (AC8, AC9).
- [x] 7. `getSummary` refuses a question that is not offered (AC2, AC3).
- [x] 8. `Vocabulary` and `QuestionVocabulary`: rename, `ipa` and the new `type` values, links, list, approved list, delete (AC12 to AC16).
- [x] 9. Permissions, `*_PERMISSION` constants, `seed.ts` (never run it), route inventory snapshot (AC17).
- [x] 10. `content/public.ts`, tokens, no `any` (AC19).
- [x] 11. Conversion script (design 7) with a test against the in-memory MongoDB, then a dry run (AC20).
- [x] 12. Documents: data dictionary, endpoint index, security and RBAC, AI scoring, queues and realtime, system diagrams, system overview, requirements, technical debt, backlog.
- [x] 13. `pnpm test`, `pnpm check`, `pnpm build`, `pnpm deps` against task 1; fill the evidence table.
- [x] 14. Owner: review the dry run, apply, check by hand (create a topic and questions, turn one off and try to pin it, attach a word to two questions, delete a word, make one practice attempt). (`--apply` run on `speprove` 2026-12-14, manual browser check passed; `convert-question-bank.ts` and `convert-question-bank.test.ts` removed.)

## Evidence

| Criterion | Evidence |
| :--- | :--- |
| AC1 | test: `topic.test.ts`, `question.test.ts`, `vocabulary.test.ts` |
| AC2 | test: `question.test.ts`; code: no delete route (`route-inventory.txt`) |
| AC3 | test: `question.test.ts` (`getSummary`) |
| AC4 | test: `topic.test.ts` |
| AC5 | code: `question-spelling.service.ts` and `nspell` dictionaries removed |
| AC6 | test: `question.test.ts` |
| AC7 | test: `question.test.ts` |
| AC8 | test: `question.test.ts` |
| AC9 | test: `topic.test.ts`, `question.test.ts`, `vocabulary.test.ts` |
| AC10 | test: `question.test.ts` |
| AC11 | code: the job, extractor, queue name and call are gone; `pnpm test`, `pnpm build` pass |
| AC12 | test: `vocabulary.test.ts` |
| AC13 | test: `vocabulary.test.ts` |
| AC14 | test: `vocabulary.test.ts` |
| AC15 | test: `vocabulary.test.ts` |
| AC16 | test: `vocabulary.test.ts` |
| AC17 | test: `topic.test.ts`, `question.test.ts`, `vocabulary.test.ts` (401, 403) |
| AC18 | test: `topic.test.ts`, `question.test.ts`, `vocabulary.test.ts` |
| AC19 | code: `content/public.ts`, tokens in the module constants, no `any` in the three folders |
| AC20 | applied on `speprove` 2026-12-14 (one-time script and its test removed afterwards); docs updated |

## Dry Run (2026-12-14, database `speprove`, nothing written)

63 topics and 1071 questions to convert, no duplicate question, no soft-deleted row; 1 word and 1 link to copy, 59 pending AI suggestions left out; 1 word without a type: `fast-paced`; rename `TOPIC:VIEW:ALL` and `QUESTION:VIEW:ALL`; add 4 `VOCABULARY` codes.

## Result

`pnpm test` 444 pass, 1 skipped; `pnpm build` passes; lint 0 errors, 112 warnings (125 at baseline); `pnpm deps` 0 errors, 30 warnings (38 at baseline).
