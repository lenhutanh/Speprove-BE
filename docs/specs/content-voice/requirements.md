# Content Voice: Requirements

> Repository: `speprove-be` only.
> Branch: `feat/voice-catalog` (backlog row 15), from `main` after `refactor/tts` (merged as BE #84).
> Status: **Approved** (step 1, 2026-12-12).

---

## 1. Goal

Let an admin curate the voice catalog in `content/voice` from the voices the TTS engine really offers: pick a voice from the engine's list, hear it, tune it, turn it on or off and choose the default, without editing code. A voice that is turned off never breaks a learner: their audio falls back to the default voice.

## 2. Context

### 2.1. Current State

2.1.1. `refactor/tts` left the catalog untouched on purpose (its requirements 5.5). It exposed `ProviderVoice` and `ITTSProvider.listVoices()` (Edge voice-list API: `voiceCode`, `name`, `gender`, `locale`, `localeName`), but `TTSService` does not expose it yet.
2.1.2. Allowed voices are hardcoded: `VOICES = ['en-US-AriaNeural', 'en-US-GuyNeural']` (a `z.enum` in `voice.validation.ts`). The admin types `gender` by hand and `locale` is cut out of the code string, so both can disagree with the engine.
2.1.3. Status is one-way: `PUT /voice/activate/:id` turns a `PENDING` voice `ACTIVE`; nothing turns it off. The voice borrows the generic `STATUS` of `core/persistence` (`ACTIVE 1`, `PENDING 0`, plus `PROCESSING`, `LOCKED`, `DELETED`, `REJECTED`, `FAILED` that mean nothing for a voice). `PENDING` means "waiting for something", not "turned off", and `STATUS` has no `INACTIVE`. Coding standards 2.5 want statuses in the module's own `*.constants.ts`. `PUT /voice/:id` edits only `PENDING` voices, so the speed or pitch of a live voice cannot be tuned.
2.1.4. `PUT /voice/:id` has no permission check: any logged-in user can edit a voice that is not active yet. `VOICE:UPDATE` exists in the seed but is not used.
2.1.5. The default voice is only set by the seed (`isDefault`, partial unique index). No endpoint changes it.
2.1.6. There is no admin list: `GET /voice` returns active voices only, without status, speed or pitch. A pending voice cannot be heard (`GET /voice/:id/sample-audio` requires `ACTIVE`).
2.1.7. Callers resolve a voice with `findActiveById`, which throws `404` for a voice that is not active: account `updateSelectedVoice`, mock test creation, and `getAudio`/`getAudios` (question, vocabulary, word and mock test audio). So if a voice ever went off, every learner who chose it would lose all audio.
2.1.8. Admins use the API directly; no client calls the admin routes. Learner clients use `GET /voice`, `GET /voice/default`, `GET /voice/:id/sample-audio` and the audio endpoints.
2.1.9. Fields of `Voice`, reviewed against their use:

- `speed` (number, 0.5 to 2, default 1) is a multiplier, as in a media player's "1.2x". The engine's word is `rate`, as a percentage; the tts spec kept `speed` as the stored name and the Edge adapter maps `1.2` to `+20%`. The name is fine. The adapter rounds to whole percents.
- `pitch` (number, -20 to 20, default 0) is a percentage (the adapter sends `+5%`), but nothing says so. Unlike `speed` it is not `required`, so the code reads `voice.pitch ?? 0`.
- The min and max values are written twice (model and Zod schema), and `name`, `voiceCode`, `locale` have no length bounds.
- `SOFT_DELETE_FIELDS` (`deletedAt`, `deletedBy`) is spread in, but no code deletes a voice and turning off replaces deleting (2.2.3).
- The index `{ locale: 1, gender: 1 }` serves no query: every query filters by `status`, `_id` or `isDefault`. The collection holds a few dozen rows at most.
- `gender` is a number (`GENDER_KIND = { MALE: 0, FEMALE: 1 }`), while the engine list gives `'female' | 'male'`. The Edge list has only two genders (checked 2026-12-12: 315 voices, 159 `Female`, 156 `Male`; English 24 and 23; no `Neutral`), and the adapter already leaves out any other gender, so `VOICE_GENDER` has two values. A voice with another gender is simply not offered (AC1). On the tts side, `ProviderVoiceGender` is written as a literal union `'female' | 'male'` instead of being derived from a constant.
- Coding standards name enum constants `UPPER_SNAKE_CASE` but say nothing about their values, and `docs/03-architecture/03-data-persistence.md` 2.3 says "statuses and kinds are numbers".
- `name` (unique), `voiceCode` (unique) and `isDefault` (partial unique index) are fine.

2.1.10. Edge rate-limits per IP (about 3 quick calls, then HTTP 429 for a while); `tts` already protects calls with timeout, circuit breaker and a concurrency limit, and maps failures to `SYS_004` (503).

### 2.2. Decisions

2.2.1. **Voice stays in `content/voice`**; `tts` stays a capability that owns no catalog (architecture-refactor design 4.5).
2.2.2. **The engine's list is the source of truth for what can be added.** A voice is validated against `listVoices()` when it is created; `gender` and `locale` are copied from the engine, not typed by the admin. The list is read from the engine on each admin request: no cache (backlog row 17).
2.2.3. **On/off, never deleted.** A voice has its own `VOICE_STATUS = { ACTIVE: 'ACTIVE', INACTIVE: 'INACTIVE' }` and toggles between them. Accounts and mock test sessions keep the voice id they stored.
2.2.4. **An off voice resolves to the default.** Wherever a stored voice id is used for audio, a voice that is off (or missing) resolves to the active default voice; the stored id is not rewritten, so turning the voice back on restores the learner's choice.
2.2.5. **Admin writes check the engine first.** Creating a voice, or changing its speed or pitch, generates its sample through `TTSService` and saves only if that succeeds (the list is not a promise that every voice can be synthesized). The admin waits; learner audio stays lazy.
2.2.6. **Only Microsoft-compatible engines** (Edge now, Azure later): a voice stores only `voiceCode`.
2.2.7. **Enums are `UPPER_SNAKE_CASE` strings equal to their key, constant first, type derived.** Every enum of the voice is an `as const` object in `voice.constants.ts` whose values repeat the keys (`ACTIVE: 'ACTIVE'`), and its type is derived from it (`type VoiceStatus = (typeof VOICE_STATUS)[keyof typeof VOICE_STATUS]`), never written as a literal union. `gender` becomes `VOICE_GENDER = { FEMALE: 'FEMALE', MALE: 'MALE' }`. The rule covers stored or returned domain values; technical strings (socket events, queue names, MIME types) keep their own format. The rule is written once in the docs (AC24); enums of other modules are not changed here.
2.2.8. **Fixed sample text.** A voice is heard through its sample, always `VOICE_SAMPLE_TEXT`; no endpoint synthesizes a text sent by the client.

## 3. User Stories

3.1. As an **admin**, I want to see the voices the engine offers, so that I can add one without asking a developer to edit code.
3.2. As an **admin**, I want to hear a voice and tune its speed and pitch before learners hear it, so that the catalog only holds voices that sound right.
3.3. As an **admin**, I want to turn a voice off and on and choose the default voice, so that I can manage the catalog without deleting data.
3.4. As a **learner**, I want my audio to keep playing if the voice I chose is turned off, so that my practice is never broken.

## 4. Acceptance Criteria

### 4.1. Engine Voice List

- **AC1.** WHEN an admin with permission calls `GET /voice/engine-voices` THEN it returns the engine's English voices (`locale` starting with `en-`, 7.1) whose code matches `VOICE_CODE_RULE`, as `{ voiceCode, name, gender, locale, localeName, inCatalog }[]`, where `inCatalog` tells whether the catalog already holds that `voiceCode`.
- **AC2.** WHEN the engine is unreachable THEN the endpoint fails with `503` (`SYS_004`) and nothing else is affected.
- **AC3.** Every admin route (section 6) checks the login, then its own permission, in the route (`authMiddleware.isAuthorized`, then `hasPermission`). WHEN not logged in THEN `401`; WHEN the caller lacks that route's permission THEN `403` (`PERMISSION_DENIED`), and one permission never opens another route (`VOICE:LIST` cannot create or update, `VOICE:CREATE` cannot update). A super admin passes every check. The learner routes stay public and only ever expose active voices.

### 4.2. Create

- **AC4.** WHEN an admin creates a voice with `{ voiceCode, name?, speed?, pitch? }` THEN `gender` and `locale` come from the engine, `name` defaults to the engine's name, and the voice is created **off** (`INACTIVE`) with its sample already generated, so the admin can hear it before learners see it.
- **AC4a.** `voiceCode` is checked three times before anything is saved: (1) its **format** (`VOICE_CODE_RULE`, Microsoft's voice name `<lang>-<locale parts>-<Name>Neural`, checked against all 315 Edge codes, plus the length bounds), in Zod and in the model, so a malformed code is rejected without calling the engine; (2) its **presence** in the engine's English list, compared ignoring case, and the engine's spelling is what gets stored (`en-us-arianeural` is saved as `en-US-AriaNeural`); (3) a real **synthesis** of the sample (AC6). The duplicate check (AC5) runs on the engine's spelling.
- **AC5.** WHEN `voiceCode` has a bad format THEN `400` (validation), no engine call. WHEN it is not in the engine's English list THEN `400` (`BAD_REQUEST`). WHEN it is already in the catalog (any status) THEN `409` (`DUPLICATE_ENTRY`, `RES_002`). Nothing is saved in any of these cases.
- **AC5a.** `speed` has at most two decimals and `pitch` is an integer, else `400` (validation): the engine only takes whole percents, so `1.234` and `1.23` would sound the same but be cached twice.
- **AC5b.** `name` is unique **ignoring case** (`Aria` and `aria` cannot both exist); a clash gives `409` (`DUPLICATE_ENTRY`). WHEN `name` is omitted and the engine's name is already used by another voice (a name an admin typed earlier; the 47 English engine names are distinct today) THEN `409` with a message asking for a `name`. WHEN `name` is omitted and the engine's name breaks the name bounds THEN `400` asking for a `name`. Both are checked before the sample is generated.
- **AC6.** WHEN the sample cannot be generated (engine down, rejected voice, empty audio) THEN `503` (`SYS_004`) and no voice is saved.
- **AC7.** The hardcoded `VOICES` list and the client-supplied `gender` are removed from the create contract.

### 4.3. Update

- **AC8.** WHEN an admin updates a voice (on or off) THEN `name`, `speed` and `pitch` can change; `voiceCode`, `gender` and `locale` cannot (7.2): they are stripped from the body, like any unknown field.
- **AC9.** WHEN `speed` or `pitch` changes THEN the sample for the new values is generated first; WHEN that fails THEN `503` and the voice is unchanged. Audio for the old values stays in the cache and is no longer hit.
- **AC9a.** WHEN `speed` or `pitch` of an **active** voice changes THEN learners hear the new values from their next audio on, including inside a mock test already running; every text of that voice is generated again on first use (the cache key includes speed and pitch). The data dictionary notes this cost.
- **AC10.** `PUT /voice/:id` requires `VOICE:UPDATE` (fixes 2.1.4). WHEN the body has no `name`, `speed` or `pitch` (empty, or only stripped fields) THEN `400`.

### 4.4. On/Off and Default

- **AC11.** WHEN an admin turns a voice on or off THEN its status becomes `ACTIVE` or `INACTIVE`. Asking for the state it already has succeeds without change (idempotent), except AC11a.
- **AC11a.** WHEN an admin turns a voice on (also when it is already on) and no default voice exists (a fresh catalog, or data repaired by hand) THEN that voice also becomes the default, in the same request. A voice is never default at creation (it is created off, and only an active voice can be the default), and create has no `isDefault` field.
- **AC12.** WHEN an admin tries to turn off the default voice THEN `400` (`BAD_REQUEST`): another voice must be made default first. With AC11a and AC13 this keeps the invariant: as soon as one voice is on, exactly one active default exists.
- **AC13.** WHEN an admin makes an **active** voice the default THEN it becomes the only default (the previous default loses the flag in the same operation). WHEN the voice is off THEN `400`.
- **AC14.** No endpoint deletes a voice.

### 4.5. Model

- **AC14a.** `status` is `VOICE_STATUS` and `gender` is `VOICE_GENDER`, both stored as strings with a Mongoose `enum` and a derived type exported from `voice.constants.ts` (2.2.7). `GENDER_KIND` is removed; `content/voice` no longer uses `STATUS` from `core/persistence`. Default on create: `INACTIVE`.
- **AC14b.** In `tts`, `ProviderVoiceGender` is derived from a constant (`PROVIDER_VOICE_GENDER = { FEMALE: 'FEMALE', MALE: 'MALE' }`) exported through `tts/public.ts`; the Edge and fake adapters use it; `content/voice` maps it to `VOICE_GENDER` explicitly (no constant shared across the boundary).
- **AC14c.** WHEN the learner endpoints return a voice THEN `gender` is `'FEMALE'` or `'MALE'` (was `0`/`1`). This is the one change of response shape; the API contract docs state it.
- **AC14d.** `pitch` is `required` with default `0`, like `speed`; the data dictionary states the units (`speed`: multiplier, `pitch`: percent).
- **AC14e.** Every stored string and number of `Voice` has a floor and a ceiling, defined once in `VOICE_LIMITS`: `name` 1 to 50 characters, `voiceCode` 1 to 64, `locale` 2 to 16, `speed` 0.5 to 2 with at most two decimals, `pitch` -20 to 20, integer. Enums are bounded by their constant.
- **AC14f.** The model and the Zod schemas apply the **same** rules from the same constants: for each field a client sends (`name`, `voiceCode`, `speed`, `pitch`, `status`), a value accepted by one layer is accepted by the other and a value rejected by one is rejected by the other (min, max, integer, decimals, enum, trim, format). Fields filled by the server (`gender`, `locale`) are bounded in the model only. A unit test runs the boundary values through both layers.
- **AC14g.** `SOFT_DELETE_FIELDS` and the unused `{ locale: 1, gender: 1 }` index are removed; `sync-indexes` drops the index.

### 4.6. Existing Data

- **AC14h.** Stored voices are converted by a throwaway script, run on each database that holds voices and then deleted (7.7): `status` `1` → `ACTIVE`, any other number → `INACTIVE`; `gender` `1` → `FEMALE`, `0` → `MALE`. The seed writes the new values.
- **AC14i.** The same script restores the invariant of AC12, so the new rules never start from a broken state: a voice with `deletedAt` set becomes `INACTIVE` and loses `isDefault` (without the soft delete field it would otherwise come back); an inactive voice loses `isDefault`; a missing `pitch` becomes `0`; then, if active voices exist and none is default, the oldest active voice becomes the default. Names that differ only by case are reported (the new index would fail on them) and left for the owner to rename. Each repair is logged with the voice id.
- **AC14j.** Voices created before this branch have no sample in the audio cache (`refactor/tts` changed the key). Active ones get it the first time a learner plays it. Inactive ones get it the first time their sample is played (AC16); the script lists them; the seed creates none.

### 4.7. Admin List

- **AC15.** WHEN an admin with permission calls `GET /voice/all` THEN every voice is returned (on and off) with `status`, `speed`, `pitch` and `isDefault`. No voice list looks up or returns sample audio (amended 2026-12-13).
- **AC16.** WHEN `GET /voice/:id/sample-audio` is called THEN the sample of that voice, on or off, is returned and generated if missing. Admins and learners hear a voice this way, when they press play (amended 2026-12-13).

### 4.8. Learners and Resolution

- **AC17.** WHEN any audio is requested with a voice id whose voice is off or missing (question, vocabulary, word audio; mock test question, instruction and closing audio) THEN the default voice is used and the request succeeds. The stored `selectedVoiceId` and the session's `voiceId` are not changed.
- **AC18.** WHEN a learner selects a voice that is off THEN `404` as today (only active voices can be chosen). WHEN a mock test is started with an off voice id THEN the default voice is used and stored on the new session (7.3).
- **AC18a.** WHEN a voice is turned off during a mock test that uses it THEN the next audio of that test uses the default voice (accepted: the examiner's voice changes, the test goes on). A learner can still play the sample of a voice turned off after their list was loaded (AC16); selecting it answers `404` (AC18).
- **AC19.** `GET /voice`, `GET /voice/default` and `GET /voice/:id/sample-audio` keep their paths. The lists show active voices only, without `sampleAudioUrl` (AC15), and `gender` changes as in AC14c.
- **AC20.** Resolving a voice costs at most one query per request, whether or not it falls back.

### 4.9. Boundaries, Tests and Docs

- **AC21.** `content/voice` imports `tts` only through `tts/public.ts`; the `tts` changes are `TTSService.listVoices` and `PROVIDER_VOICE_GENDER`. No cache is added.
- **AC22.** The seed stays valid: seeded voices exist in the engine list and the voice permission codes are exactly those the routes check (7.5).
- **AC23.** Unit tests next to their file (service rules, mapper, validation parity of AC14f); an integration test in `tests/integration/content/` for the admin flow, the permissions and the learner fallback, with the fake TTS provider. The route inventory snapshot is updated.
- **AC24.** Docs updated in the same branch: endpoint index and API contract (voice routes, `gender`), data dictionary (voice), coding standards 2.5 and `03-data-persistence.md` 2.3 (the enum rule of 2.2.7), test plan, `docs/plan/technical-debt.md` (F13 and 4.5 for the voice), `docs/plan/backlog.md` row 15, `docs/plan/handoff.md` (where the script was run).
- **AC25.** `pnpm check`, `pnpm test` and `pnpm build` pass.

## 5. Out of Scope

5.1. Any client change.
5.2. Caching the engine list or the voice list.
5.3. A second engine, per-provider voice codes, `TTS_PROVIDER`.
5.4. Rewriting stored `selectedVoiceId` or session `voiceId` when a voice goes off.
5.5. Cleaning up audio of old speed/pitch values.
5.6. `content/public.ts`.
5.7. Checking periodically that catalog voices still exist in the engine.
5.8. Changes outside `content/voice` beyond the two that this ticket forces: `tts` (AC14b, AC21) and mock test creation (AC18).
5.9. Pagination of the admin list: the catalog is bounded by the engine's English voices (47 on 2026-12-13), under the list cap of 100.

## 6. Endpoints (details in design section 2.4)

| Method | Path                             | Permission     | Purpose                                         |
| :----- | :------------------------------- | :------------- | :---------------------------------------------- |
| GET    | `/voice/engine-voices`           | `VOICE:LIST`   | AC1 to AC3                                      |
| GET    | `/voice/all`                     | `VOICE:LIST`   | AC15, AC16                                      |
| POST   | `/voice`                         | `VOICE:CREATE` | AC4 to AC7                                      |
| PUT    | `/voice/:id`                     | `VOICE:UPDATE` | AC8 to AC10                                     |
| PUT    | `/voice/:id/status` `{ status }` | `VOICE:UPDATE` | AC11, AC12 (replaces `PUT /voice/activate/:id`) |
| PUT    | `/voice/:id/default`             | `VOICE:UPDATE` | AC13                                            |

## 7. Decisions on the Open Questions (2026-12-12)

7.1. **English only.** The engine has 315 voices, 47 English across 14 locales; only `en-*` voices are listed and accepted (IELTS is English).
7.2. **`voiceCode` is immutable after create.** Changing the code changes the person speaking; adding a new voice and turning the old one off is clearer.
7.3. **A mock test started with an off voice id** falls back to the default (same rule as audio, AC17) instead of today's `404`. The account's "select voice" stays strict (AC18).
7.4. **`GET /account/me` when the selected voice is off** returns the stored `selectedVoiceId` unchanged and adds no query; playback falls back on the server (AC17).
7.5. **Permission codes.** Format `RESOURCE:ACTION[:SCOPE]` (`01-security-and-rbac.md` 2.1), where the scope `ALL` means "any record, not only the user's own". A voice has no owner, so voice codes take no scope: `VOICE:VIEW:ALL` used the scope for "list", and `VOICE:ACTIVATE:PENDING` put a status where the scope goes. One code per kind of access, reused across routes, because whoever tunes a voice also turns it on and picks the default and none of it touches users or money: `VOICE:LIST`, `VOICE:CREATE`, `VOICE:UPDATE` (section 6). The seed drops `VOICE:DELETE`, `VOICE:VIEW`, `VOICE:VIEW:ALL` and `VOICE:ACTIVATE:PENDING`. Existing databases keep the old rows until reseeded, which is harmless.
7.6. **Endpoints** as in section 6; `PUT /voice/activate/:id` (no client calls it) is replaced by `PUT /voice/:id/status`.
7.7. **Converting stored voices (AC14h to AC14j)**: a throwaway script, run once on each database that holds voices (idempotent), then deleted. It is not committed and gets no `package.json` entry. Reseeding is not used, because accounts reference voice ids. The repo keeps the description of what it did (design 2.8) and the handoff note.
