# Content Voice: Tasks

> Repository: `speprove-be` only. Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Branch: `feat/voice-catalog` (from `main` at `a4c587f`). Status: **Approved** (step 3, 2026-12-12), in progress.
> Rules: tick each task as soon as it is done. Tests of the current behaviour first where a task changes behaviour (testing strategy 4.1). Commits stay local; the owner pushes. No attribution trailer in commits. Comments only say why, never what (coding standards 3.9, 8.1): no comment that repeats the code, no AC numbers or ticket names in code comments, no banner lines.

---

## 1. Setup

- [x] 1. [BE] Create branch `feat/voice-catalog` from an up-to-date `main` (BE #84 `refactor/tts` is in).

## 2. Shared Helper and `tts`

- [x] 2. [BE] `src/core/utils/validators.util.ts`: `hasAtMostDecimals(value, digits)`; `validators.util.test.ts` (1.2, 1.23, 1.234, float noise such as `0.1 + 0.2`). (AC5a, AC14f)
- [x] 3. [BE] `src/modules/tts/tts.constants.ts`: `PROVIDER_VOICE_GENDER`; `adapters/tts.provider.interface.ts`: `ProviderVoiceGender` derived from it; `edge-tts.provider.ts` (`EDGE_GENDERS`) and `fake-tts.provider.ts` use the constant; `edge-tts.provider.test.ts` expects the new values. (AC14b)
- [x] 4. [BE] `src/modules/tts/tts.service.ts`: `listVoices()`; `public.ts` exports `PROVIDER_VOICE_GENDER`; test in `tts.service.test.ts` (forwards the provider list, provider error stays `SYS_004`). (AC2, AC21)
- [x] 4a. [BE] `src/core/persistence/database-error.util.ts` (`isDuplicateKeyError`, `duplicateKeyFields`, `isTransientDatabaseError`) with its test; `errorMiddleware`, `auth-oauth`, `payment`, `notification`, `attempt`, `tts` and `voice` use it in place of their own checks; the response to the client is unchanged. (AC11a; owner's decision 2026-12-12)

## 3. Voice Model, Constants and Validation

- [x] 5. [BE] `src/modules/content/voice/voice.constants.ts`: `VOICE_STATUS`, `VOICE_GENDER` with derived types, `VOICE_LIMITS`, `VOICE_ENGINE_LOCALE_PREFIX`, `VOICE_CODE_RULE`; remove `GENDER_KIND` and `VOICES`. (AC7, AC14a, AC14e)
- [x] 6. [BE] `voice.model.ts` as design 2.2: string enums, bounds from `VOICE_LIMITS`, `speed` decimals and `pitch` integer validators, `pitch` required, `voiceCode` `match`, case-insensitive `name` index, no `SOFT_DELETE_FIELDS`, no `{ locale, gender }` index. (AC14a, AC14d, AC14e, AC14g, AC5b)
- [x] 7. [BE] `voice.validation.ts`: shared field schemas (`voiceNameSchema`, `voiceSpeedSchema`, `voicePitchSchema`), `createVoiceSchema` (code format), `updateVoiceSchema` (at least one field), `updateVoiceStatusSchema`; `voice.type.ts` body types. `voice.validation.test.ts`: the boundary values of design section 6 give the same verdict from Zod and from `new Voice(...).validate([field])`. (AC4a, AC5a, AC10, AC14f)
- [x] 8. [BE] `voice.dto.ts` (`PublicVoiceResponseDto` with `VoiceGender`, `VoiceResponseDto`, `EngineVoiceResponseDto`) and `voice.mapper.ts` (`toResponse`, `toEngineVoice` with the provider-to-voice gender map); `voice.mapper.test.ts`. (AC1, AC14b, AC14c, AC15)

## 4. Repository and Service

- [x] 9. [BE] `voice.repository.interface.ts` and `voice.repository.ts`: `findActiveOrDefault(id)` (one query), `getRandom` on `VOICE_STATUS.ACTIVE`. (AC17, AC20)
- [x] 10. [BE] `voice.service.ts` learner side: `resolveVoice`; `getAudio`/`getAudios` use it; `getList`, `getDefault`, `getSampleAudio`, `findActiveById` on `VOICE_STATUS`; remove `findById` and `activate` if no caller is left (`grep`). Tests in `voice.service.test.ts`: requested, fallback, none, off sample still `400`. (AC17, AC18, AC18a, AC19, AC20)
- [x] 11. [BE] `voice.service.ts` admin reads: `listEngineVoices` (English and code rule filter, `inCatalog`, one catalog query) and `listAll` (samples in one batch, no engine call). Tests. (AC1, AC2, AC15, AC16)
- [x] 12. [BE] `voice.service.ts` `createNew` in the order of design 2.5 (engine lookup ignoring case, engine spelling stored, duplicate code, name from engine with bounds and case-insensitive clash, sample first, `INACTIVE`). Tests: malformed code never reaches the service, not offered, non-English, other case, duplicate code, duplicate name, engine name too long, sample failure saves nothing. (AC4 to AC7, AC4a, AC5b)
- [x] 13. [BE] `voice.service.ts` `update`: any status, sample first only when `speed` or `pitch` change, mapper response. Tests: name only (no engine call), speed change, sample failure leaves the voice unchanged. (AC8, AC9, AC9a)
- [x] 14. [BE] `voice.service.ts` `setStatus` and `setDefault` (conditional writes, transaction for `setDefault`, first voice turned on becomes default, duplicate key ignored). Tests: idempotent, default cannot be turned off, inactive cannot be default, previous default unset, already active voice becomes default when none exists, a later voice does not. (AC11, AC11a, AC12, AC13)

## 5. Routes and Callers

- [x] 15. [BE] `voice.controller.ts` and `voice.route.ts`: routes of design 2.4 with `VOICE:LIST`, `VOICE:CREATE`, `VOICE:UPDATE`; static paths before `/:id`; remove `PUT /voice/activate/:id`. (AC3, AC10, AC14, section 6)
- [x] 16. [BE] `src/modules/practice/mock-test/speaking-session.service.ts`: `create` uses `voiceService.resolveVoice` when a voice id is given; `speaking-session.service.test.ts` covers an off voice id. (AC18)
- [x] 17. [BE] `src/scripts/seed.ts`: voice permissions `VOICE:LIST`, `VOICE:CREATE`, `VOICE:UPDATE` only; seeded voices with `VOICE_STATUS` and `VOICE_GENDER`. (AC22)

## 6. Integration Tests

- [x] 18. [BE] Update tests that build voices with numbers: `tests/integration/auth/security.test.ts`, `tests/integration/billing/callers.test.ts`, `tests/integration/tts/generated-audio.test.ts` (and anything else `grep GENDER_KIND` or `STATUS` on voices finds). (AC14a)
- [x] 19. [BE] `tests/integration/content/voice.test.ts` (fake provider, in-memory Mongo): admin flow over HTTP (engine list → create → sample URL in `/voice/all` while off → turn on, becomes default → second voice → set default → old default can be turned off), the route matrix of design 2.7 (`401` without a token, `403` with no or another voice permission, success with its own permission and as super admin, learner routes public), learner fallback (question audio with an off voice uses the default, `selectedVoiceId` unchanged), `resolveVoice` costs one query. (AC1 to AC20)
- [x] 20. [BE] `tests/integration/main/__snapshots__/route-inventory.txt` updated (new routes, `activate` removed). (AC23)

## 7. Docs

- [x] 21. [BE] `docs/07-development-guides/01-coding-standards.md` 2.5 (enum values `UPPER_SNAKE_CASE` equal to the key, constant first, type derived) and `docs/03-architecture/03-data-persistence.md` 2.3 pointing at it. (AC24, decision 2.2.7)
- [x] 22. [BE] `docs/08-integration-contracts/03-endpoint-index.md` section `/voice` (routes, permissions, `gender` values); `docs/03-architecture/06-data-dictionary.md` 7.2 (fields, bounds, units, enums, re-generation cost of AC9a); `docs/06-testing/02-test-plan.md` (voice tests). (AC24)
- [x] 23. [BE] `docs/plan/technical-debt.md` (voice part of F13 and 4.5 fixed), `docs/plan/backlog.md` row 15, `docs/plan/handoff.md` (state of the branch, the throwaway script and where it was run). (AC24)

## 8. Verification

- [x] 24. [BE] `pnpm check`, `pnpm test`, `pnpm build` pass. (AC25)
- [x] 25. [BE] Boundary check by `grep`: `content/voice` imports only `tts/public.ts` from `tts`; no `STATUS` from `core/persistence` and no `GENDER_KIND` left in voice code; no literal union for voice or provider gender. (AC14a, AC14b, AC21)
- [x] 26. [BE] Throwaway script (design 2.8), written outside the repo: step 0 to 3 on a copy of the local database, run twice (second run changes nothing), read the voices back (strings only, one active default, no active row with `deletedAt`); then on each real database that holds voices, then `pnpm db:sync-indexes`; record the databases in the handoff; delete the script. (AC14h to AC14j)
- [ ] 27. [BE] Manual check against a local stack (owner): engine list, create a voice (its sample plays from `/voice/:id/sample-audio` while it is off), turn it on, make it default, turn the old default off, a learner whose voice is off still hears question audio, a mock test plays. (AC1 to AC20)

## Amendment of 2026-12-13: Samples on Play Only

- [x] 28. [BE] Voice lists carry no `sampleAudioUrl`; `GET /voice/:id/sample-audio` serves a voice on or off; `TTSService.findAudios` removed; unit and integration tests, requirements, design and endpoint index updated. `pnpm test` and `pnpm build` pass. (AC15, AC16, AC18a, AC19)
