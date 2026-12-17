# Content Voice: Design

> Repository: `speprove-be` only.
> Requirements: [requirements.md](./requirements.md) (approved 2026-12-12).
> Status: **Approved** (step 2, 2026-12-12).

---

## 1. Overview

The catalog stays where it is (`content/voice`) and keeps its layers; the work is to give it a lifecycle that matches the engine:

- **The engine list is read through `tts`.** `TTSService.listVoices()` forwards to the provider (already behind `ResilienceClient`). `content/voice` filters English voices, marks which ones are already in the catalog, and uses the same list to validate a create. No cache (decision 2.2.2).
- **Every admin write that changes the sound calls the engine first.** Create, and an update of `speed` or `pitch`, call `TTSService.getOrCreateAudio` for the sample text with the new values; the database write happens only after that succeeds (decision 2.2.5). A failure is the `SYS_004` that `tts` already throws.
- **Status and gender become module enums.** `VOICE_STATUS` and `VOICE_GENDER` are `UPPER_SNAKE_CASE` strings in `voice.constants.ts`, with derived types; a throwaway script converts stored numbers (AC14a, AC14h).
- **The invariant "one active default" is kept by conditional writes**, not by reading then writing: turning off filters on `isDefault: false`, making default filters on `status: ACTIVE` and runs in a transaction with the unset of the previous default (AC12, AC13).
- **Resolution is one query.** `resolveVoice(id)` reads `{ status: ACTIVE, $or: [{ _id: id }, { isDefault: true }] }` (at most two rows) and prefers the requested voice (AC17, AC20). All audio paths go through it.

Alternatives considered and rejected:

- **`isActive: boolean`**: simpler, but the coding standards ask for a status constant and the owner chose one rule for enums (decision 2.2.7).
- **Validating `voiceCode` with a hardcoded list refreshed by hand**: it is what exists today and is the problem.
- **Generating the sample after the write, in the background**: the voice could be saved but never playable, which is the case decision 2.2.5 rules out.
- **Two queries for resolution (by id, then default)**: simpler to read, but one extra query on every fallback; the `$or` query costs the same as today's `findActiveById`.

## 2. Backend Changes

### 2.0. Database Error Checks in One Place (AC11a)

`setStatus` ignores the duplicate key error of the partial unique index on `isDefault`. Seven places compared `code === 11000` with their own local helper, and `errorMiddleware` also read MongoDB's `keyPattern`, code `50` and network error names itself. All of this moves to one file whose single job is to classify database errors, `src/core/persistence/database-error.util.ts`: `isDuplicateKeyError`, `duplicateKeyFields` and `isTransientDatabaseError`. The seven places (`errorMiddleware`, `auth-oauth`, `payment`, `notification`, `attempt`, `tts`, `voice`) call it, so only `core/persistence` knows the database's codes and error names (data persistence 3.7). The name says what the file holds, not the technology (coding standards 3.5, 3.7). Owner's decision (2026-12-12). What the client sees does not change: `409` `RES_002` names the fields of the index only (`voiceCode already exists`), never the value, the collection, the index name or the database message; voice checks code and name before writing and answers its own message.

### 2.1. `tts` (AC14b, AC21)

In `tts.constants.ts` and `adapters/tts.provider.interface.ts`:

```ts
export const PROVIDER_VOICE_GENDER = { FEMALE: 'FEMALE', MALE: 'MALE' } as const
export type ProviderVoiceGender = (typeof PROVIDER_VOICE_GENDER)[keyof typeof PROVIDER_VOICE_GENDER]
```

- `edge-tts.provider.ts`: `EDGE_GENDERS = { Female: PROVIDER_VOICE_GENDER.FEMALE, Male: PROVIDER_VOICE_GENDER.MALE }`. `fake-tts.provider.ts` uses the constant.
- `tts.service.ts`: `listVoices(): Promise<ProviderVoice[]>` returns `this.provider.listVoices()`. Errors are already `SYS_004`.
- `public.ts` also exports `PROVIDER_VOICE_GENDER`.

### 2.2. `content/voice` Model and Constants (AC14a, AC14d to AC14g)

In `voice.constants.ts`:

```ts
export const VOICE_STATUS = { ACTIVE: 'ACTIVE', INACTIVE: 'INACTIVE' } as const
export type VoiceStatus = (typeof VOICE_STATUS)[keyof typeof VOICE_STATUS]

export const VOICE_GENDER = { FEMALE: 'FEMALE', MALE: 'MALE' } as const
export type VoiceGender = (typeof VOICE_GENDER)[keyof typeof VOICE_GENDER]

export const VOICE_LIMITS = {
  NAME_MIN: 1,
  NAME_MAX: 50,
  VOICE_CODE_MIN: 1,
  VOICE_CODE_MAX: 64,
  LOCALE_MIN: 2,
  LOCALE_MAX: 16,
  SPEED_MIN: 0.5,
  SPEED_MAX: 2,
  SPEED_DECIMALS: 2,
  PITCH_MIN: -20,
  PITCH_MAX: 20
} as const
export const VOICE_ENGINE_LOCALE_PREFIX = 'en-'
export const VOICE_CODE_RULE = /^[a-z]{2,3}(-[a-z0-9]+){1,2}-[a-z0-9]+neural$/i
export const VOICE_SAMPLE_TEXT = '…'
```

- `VOICE_SAMPLE_TEXT` is unchanged.
- The bounds were checked against the Edge list on 2026-12-12: longest `voiceCode` 32 characters (`VOICE_CODE_MAX` 64 leaves room), longest `locale` 14 (`zh-CN-liaoning`; `LOCALE_MAX` 16). `SPEED_DECIMALS` is 2 because the engine takes whole percents (`1.23` → `+23%`); `pitch` is a whole percent.
- `VOICE_CODE_RULE` is Microsoft's voice name: a language, one or two locale parts, a name ending in `Neural`. Checked on 2026-12-12: all 315 Edge codes match it, including the three-part locales (`zh-CN-liaoning-XiaobeiNeural`, `iu-Latn-CA-SiqiniqNeural`) that a two-part rule would wrongly reject. Matching is case-insensitive because the input is compared to the engine ignoring case (AC4a).

`GENDER_KIND` and `VOICES` are removed.

In `voice.model.ts`:

```ts
const voiceSchema = createBaseSchema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: VOICE_LIMITS.NAME_MIN,
    maxlength: VOICE_LIMITS.NAME_MAX
  },
  voiceCode: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    match: VOICE_CODE_RULE,
    minlength: VOICE_LIMITS.VOICE_CODE_MIN,
    maxlength: VOICE_LIMITS.VOICE_CODE_MAX
  },
  gender: { type: String, enum: Object.values(VOICE_GENDER), required: true },
  locale: {
    type: String,
    required: true,
    trim: true,
    minlength: VOICE_LIMITS.LOCALE_MIN,
    maxlength: VOICE_LIMITS.LOCALE_MAX
  },
  speed: {
    type: Number,
    required: true,
    default: 1,
    min: VOICE_LIMITS.SPEED_MIN,
    max: VOICE_LIMITS.SPEED_MAX,
    validate: (value: number) => hasAtMostDecimals(value, VOICE_LIMITS.SPEED_DECIMALS)
  },
  pitch: {
    type: Number,
    required: true,
    default: 0,
    min: VOICE_LIMITS.PITCH_MIN,
    max: VOICE_LIMITS.PITCH_MAX,
    validate: Number.isInteger
  },
  status: { type: String, enum: Object.values(VOICE_STATUS), required: true, default: VOICE_STATUS.INACTIVE },
  isDefault: { type: Boolean, required: true, default: false }
})
voiceSchema.index({ isDefault: 1 }, { unique: true, partialFilterExpression: { isDefault: true } })
voiceSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } })
```

- `SOFT_DELETE_FIELDS` and the `{ locale: 1, gender: 1 }` index are removed. `BaseRepository` then stops adding `deletedAt: null` to voice queries (it checks the schema path), so old rows that still carry `deletedAt: null` are read as before.
- Every field has a floor and a ceiling from `VOICE_LIMITS` (AC14e). The Zod schemas of section 2.4 use the same constants and the same rules (trim, min, max, integer, decimals, enum, format), field by field (AC14f):

| Field              | Mongoose                                                               | Zod (create / update)                                             |
| :----------------- | :--------------------------------------------------------------------- | :---------------------------------------------------------------- |
| `name`             | trim, `minlength` 1, `maxlength` 50, unique ignoring case              | trim, `min(1)`, `max(50)`                                         |
| `voiceCode`        | trim, `minlength` 1, `maxlength` 64, `match` `VOICE_CODE_RULE`, unique | trim, `min(1)`, `max(64)`, `regex(VOICE_CODE_RULE)` (create only) |
| `speed`            | `min` 0.5, `max` 2, at most 2 decimals                                 | `min(0.5)`, `max(2)`, at most 2 decimals                          |
| `pitch`            | `min` -20, `max` 20, integer                                           | `min(-20)`, `max(20)`, `int()`                                    |
| `status`           | `enum` `VOICE_STATUS`                                                  | `z.enum` of `VOICE_STATUS` (status route)                         |
| `gender`, `locale` | `enum` `VOICE_GENDER`; `locale` trim, 2 to 16                          | not sent by clients (from the engine)                             |

- `hasAtMostDecimals(value, digits)` is added to `src/core/utils/validators.util.ts` (generic, used by both layers): `Math.abs(value * 10 ** digits - Math.round(value * 10 ** digits)) < 1e-9`.
- `name` uniqueness ignores case (AC5b): the field has no `unique: true`; the collation index above enforces it.
- `pitch` units (percent) and `speed` (multiplier) go into the data dictionary.

### 2.3. Repository (AC12, AC13, AC17, AC20)

`IVoiceRepository` adds two methods; the rest is `BaseRepository`.

| Method                    | Query                                                                                                                  |
| :------------------------ | :--------------------------------------------------------------------------------------------------------------------- |
| `findActiveOrDefault(id)` | `find({ status: ACTIVE, $or: [{ _id: id }, { isDefault: true }] })`, at most 2 rows; returns `{ requested, fallback }` |
| `getRandom()`             | unchanged, filters on `VOICE_STATUS.ACTIVE`                                                                            |

The conditional writes use `updateOne(filter, update)` from `BaseRepository` (it returns `null` when nothing matched).

### 2.4. Endpoints (AC1 to AC19)

All under `/api/v1/voice`. Admin routes need `authMiddleware.isAuthorized` plus the permission. Static paths are declared before `/:id` routes.

| Method | Path                | Auth / permission | Request                   | Response `data`                                     | AC          |
| :----- | :------------------ | :---------------- | :------------------------ | :-------------------------------------------------- | :---------- |
| GET    | `/`                 | public            | -                         | `PublicVoiceResponseDto[]` (active only)            | AC19        |
| GET    | `/default`          | public            | -                         | `PublicVoiceResponseDto`                            | AC19        |
| GET    | `/:id/sample-audio` | public            | -                         | `{ audioUrl }` (any status)                        | AC19        |
| GET    | `/all`              | `VOICE:LIST`      | -                         | `VoiceResponseDto[]` (all statuses, sorted by name) | AC15        |
| GET    | `/engine-voices`    | `VOICE:LIST`      | -                         | `EngineVoiceResponseDto[]`                          | AC1 to AC3  |
| POST   | `/`                 | `VOICE:CREATE`    | `CreateVoiceBody`         | `VoiceResponseDto` (201)                            | AC4 to AC7  |
| PUT    | `/:id`              | `VOICE:UPDATE`    | `UpdateVoiceBody`         | `VoiceResponseDto`                                  | AC8 to AC10 |
| PUT    | `/:id/status`       | `VOICE:UPDATE`    | `{ status: VoiceStatus }` | `VoiceResponseDto`                                  | AC11, AC12  |
| PUT    | `/:id/default`      | `VOICE:UPDATE`    | -                         | `VoiceResponseDto`                                  | AC13        |

`PUT /voice/activate/:id` is removed (no client calls it). No `DELETE` route (AC14).

**DTOs** (`voice.dto.ts`), split by audience as `content/vocabulary` does (`VocabularySuggestionDto` for admins, `PublicVocabularySuggestionDto` and `toPublicResponse` for learners): `VoiceResponseDto` is the full view for admin routes, `PublicVoiceResponseDto` the short view for learner routes (`GET /voice`, `GET /voice/default`; same JSON as today except `gender`). Only type names change; no learner JSON field is added or removed.

```ts
export type PublicVoiceResponseDto = {
  id: string
  name: string
  voiceCode: string
  gender: VoiceGender
  locale: string
  isDefault: boolean
}
export type VoiceResponseDto = PublicVoiceResponseDto & {
  status: VoiceStatus
  speed: number
  pitch: number
  createdAt: string
  updatedAt: string
}
export type EngineVoiceResponseDto = {
  voiceCode: string
  name: string
  gender: VoiceGender
  locale: string
  localeName: string
  inCatalog: boolean
}
```

The mapper has `toPublicResponse(entity)` (the old `toResponse`), `toResponse(entity)` and `toEngineVoice(providerVoice, inCatalog)`; `toEngineVoice` maps `PROVIDER_VOICE_GENDER` to `VOICE_GENDER` through a `Record<ProviderVoiceGender, VoiceGender>` (no constant shared across the module boundary). Create and update now go through the mapper instead of returning the repository row (closes the voice part of technical debt 4.5).

**Validation** (`voice.validation.ts`, limits from `VOICE_LIMITS`):

```ts
createVoiceSchema = createBodySchema({
  voiceCode: z.string().trim().min(VOICE_CODE_MIN).max(VOICE_CODE_MAX).regex(VOICE_CODE_RULE, 'Invalid voice code'),
  name: voiceNameSchema.optional(),
  speed: voiceSpeedSchema.optional(),
  pitch: voicePitchSchema.optional()
})
voiceNameSchema = z.string().trim().min(NAME_MIN).max(NAME_MAX)
voiceSpeedSchema = z.number().min(SPEED_MIN).max(SPEED_MAX)
  .refine((value) => hasAtMostDecimals(value, SPEED_DECIMALS), 'At most two decimals')
voicePitchSchema = z.number().int().min(PITCH_MIN).max(PITCH_MAX)
updateVoiceSchema = updateBodySchema({ name: voiceNameSchema, speed: voiceSpeedSchema, pitch: voicePitchSchema } all optional)
  .refine(at least one field in body)
updateVoiceStatusSchema = updateBodySchema({ status: z.enum(VOICE_STATUS) })
```

`voiceCode`, `gender`, `locale` sent to `PUT /:id` are stripped (AC8). The shared field schemas are built from `VOICE_LIMITS` and reused by create and update; `voiceCode` is then checked against the engine (AC4a).

### 2.5. Service (`voice.service.ts`)

**Admin**

- `listEngineVoices()` (AC1, AC2): `tts.listVoices()`, keep `locale` starting with `VOICE_ENGINE_LOCALE_PREFIX` and `voiceCode` matching `VOICE_CODE_RULE` (so the list never offers a voice that create would reject), then one query for the catalog's `voiceCode`s (`findMany({}, { select: voiceCode })`), map with `inCatalog`. Sorted by locale then name.
- `createNew(body)` (AC4 to AC7, AC4a, AC5b). Zod has already rejected a malformed code (check 1 of AC4a).
  1. `tts.listVoices()` → find the voice among English voices comparing `voiceCode` **ignoring case**, else `BAD_REQUEST` "Voice is not offered by the engine" (check 2). From here on the engine's `voiceCode` (its exact spelling) is used.
  2. `findOne({ voiceCode: engine.voiceCode })` → `DUPLICATE_ENTRY` "Voice already in the catalog".
  3. `name = body.name ?? engine.name`; if it came from the engine and breaks the name bounds → `BAD_REQUEST` "Send a name"; `findOne({ name })` with the case-insensitive collation → `DUPLICATE_ENTRY` "Name already used, send another name".
  4. Build `{ voiceCode: engine.voiceCode, name, gender, locale, speed ?? 1, pitch ?? 0, status: INACTIVE }`.
  5. `tts.getOrCreateAudio(sample request)` (check 3; throws `SYS_004`, nothing saved).
  6. `create(...)`. A duplicate `name` or `voiceCode` from a race hits the unique index and becomes `DUPLICATE_ENTRY` in the error middleware. The sample stays in the audio cache, which is harmless (generated audio is kept).
- `update(id, body)` (AC8, AC9): `findById` → `NOT_FOUND`. If `speed` or `pitch` differ from the stored values, generate the sample for the merged values first. Then `updateById`. Any status.
- `setStatus(id, status)` (AC11, AC12): `findById` → `NOT_FOUND`; same status → return it unchanged. To `INACTIVE`: `updateOne({ _id, isDefault: false }, { status })`; `null` → `BAD_REQUEST` "Make another voice the default before turning this one off". To `ACTIVE`: `updateById` (skipped when already active), then, whether or not it was already active, if `count({ isDefault: true })` is `0`, `updateOne({ _id }, { isDefault: true })` (AC11a). A duplicate key error there means another request made its voice default at the same moment: ignored, that voice stays the default.
- `setDefault(id)` (AC13): `findById` → `NOT_FOUND`; already default → return. Inside `transactionRunner.run`: `updateMany({ isDefault: true, _id: { $ne: id } }, { isDefault: false })`, then `updateOne({ _id: id, status: ACTIVE }, { isDefault: true })`; `null` → `BAD_REQUEST` "Only an active voice can be the default" (throwing aborts the transaction, so the previous default keeps its flag).
- `listAll(query)` (AC15): `listAll(VOICE_ADMIN_LIST, query)`, one query; no audio is looked up. The `search`, `locale` and `gender` of `query` come from `docs/specs/voice-list-filter/` (it was `listAll(VOICE_LIST, {})` before).

**Learner and callers**

- `getList`, `getDefault`: `VOICE_STATUS.ACTIVE`, one query, no audio. `getSampleAudio` (AC16): `findById` → `NOT_FOUND`, then `tts.getOrCreateAudio` for the sample, whatever the status.
- `resolveVoice(id)` (AC17, AC20): `findActiveOrDefault(id)` → requested ?? fallback; neither → `NOT_FOUND` "Default voice not found" (only on a database without voices).
- `getAudio`, `getAudios`: use `resolveVoice` instead of `findActiveById`. So question, vocabulary, word and mock test audio all fall back.
- `findActiveById`: kept for `account.updateSelectedVoice` (AC18, strict).
- `findById`: removed if no caller is left after the change (checked with `grep` in the tasks).

**Caller change outside `content/voice`** (forced by AC18 and decision 7.3): `practice/mock-test/speaking-session.service.ts` `create` uses `voiceService.resolveVoice(data.voiceId)` instead of `findActiveById` when a voice id is given. Nothing else outside the module changes; `account` keeps `getDefault` and `findActiveById`.

### 2.6. Concurrency of the Default Rules (AC12, AC13)

| Race                                       | Outcome                                                                                                                                                                                                        |
| :----------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Turn off X while making X default          | Either the turn-off runs first (then `setDefault`'s filter `status: ACTIVE` misses → 400) or `setDefault` commits first (then the turn-off's filter `isDefault: false` misses → 400). Never "default and off". |
| Two first voices turned on at once (AC11a) | Both see no default; the partial unique index accepts only one `isDefault: true`; the other's duplicate key is ignored. One default.                                                                           |
| Two `setDefault` at once                   | The partial unique index and the transaction's write conflict let one commit; MongoDB retries the other, which then unsets the first. Last writer wins, one default.                                           |

### 2.7. Permissions and Seed (AC10, AC22)

**Route matrix** (AC3, AC10). Writes and admin reads are protected in the route, never only in the service:

| Route                                           | Login | Permission     | Without login              | Logged in, no permission |
| :---------------------------------------------- | :---- | :------------- | :------------------------- | :----------------------- |
| `GET /voice`, `/default`, `/:id/sample-audio`   | no    | none           | `200` (active voices only) | `200`                    |
| `GET /voice/all`, `/engine-voices`              | yes   | `VOICE:LIST`   | `401`                      | `403`                    |
| `POST /voice`                                   | yes   | `VOICE:CREATE` | `401`                      | `403`                    |
| `PUT /voice/:id`, `/:id/status`, `/:id/default` | yes   | `VOICE:UPDATE` | `401`                      | `403`                    |

**IDOR.** A voice has no owner: it is one shared catalog that admins curate, so there is no "someone else's voice" to protect and no ownership check; the permission is the whole rule. On the learner side, an id only selects among public data: an off or unknown voice id gives the default voice's audio (AC17) or `404` on selection; the sample of an off voice is a fixed sentence and can be played (AC16), its settings are never returned. The learner's own records (`selectedVoiceId`, the mock test session) are read through `req.user` by `account` and `practice`, unchanged here.

**Token freshness.** Permissions travel in the access token (`01-security-and-rbac.md` 2.4), so removing `VOICE:UPDATE` from a group takes effect at the user's next token. Accepted, as for every other permission.

- Format `RESOURCE:ACTION`, no scope (a voice has no owner): `VOICE:LIST` (both admin reads), `VOICE:CREATE`, `VOICE:UPDATE` (edit, on/off, default). One code per kind of access, reused across routes (requirements 7.5). The codes are declared once in `VOICE_PERMISSION` (`voice.constants.ts`, with the group and the names), which the routes and the seed both read, like `CREDIT_PACKAGE_PERMISSION` in billing.
- `seed.ts`: the voice permission group holds exactly those three (drop `VOICE:DELETE`, `VOICE:VIEW`, `VOICE:VIEW:ALL`, `VOICE:ACTIVATE:PENDING`), with Vietnamese names like the others; seeded voices use `VOICE_STATUS.ACTIVE` and `VOICE_GENDER`. Aria and Guy are in the Edge list (checked 2026-12-13).

### 2.8. Throwaway Conversion Script (AC14h to AC14j)

A throwaway script (requirements 7.7): written in the scratch area outside the repo, run with `ts-node -r tsconfig-paths/register -r dotenv/config <path>` against each database that holds voices, then deleted. It is not committed and has no `package.json` entry. On the raw collection (`Voice.collection`, so the new string `enum` does not reject old values), in this order:

Step 0 (AC14i): find names that differ only by case; if any, log them and stop before any change.

Step 1, convert (AC14h), and step 2, repair the invariant (AC14i):

```ts
updateMany({ status: 1 }, { $set: { status: 'ACTIVE' } })
updateMany({ status: { $in: [0, -1, -2, -3, -4, 2] } }, { $set: { status: 'INACTIVE' } })
updateMany({ gender: 1 }, { $set: { gender: 'FEMALE' } })
updateMany({ gender: 0 }, { $set: { gender: 'MALE' } })
updateMany({ deletedAt: { $ne: null } }, { $set: { status: 'INACTIVE', isDefault: false } })
updateMany({ status: 'INACTIVE', isDefault: true }, { $set: { isDefault: false } })
updateMany({ pitch: { $exists: false } }, { $set: { pitch: 0 } })
if (!(await findOne({ isDefault: true }))) oldest = findOne({ status: 'ACTIVE' }, sort createdAt 1) → set isDefault
```

Step 3 (AC14j): log the inactive voices.

Idempotent (a second run matches nothing); logs the counts and the voice id of each repair. Step 0 exists because `sync-indexes` would fail to build the case-insensitive `name` index on such names; the owner renames one by hand and runs the script again. After the script, `pnpm db:sync-indexes` drops `{ locale: 1, gender: 1 }` and builds the `name` index.

## 3. Data Flow

```mermaid
sequenceDiagram
  participant A as Admin
  participant V as content/voice
  participant T as tts
  participant E as Edge
  participant DB as voices

  A->>V: GET /voice/engine-voices
  V->>T: listVoices()
  T->>E: voice list
  V->>DB: catalog voiceCodes (1 query)
  V-->>A: English voices + inCatalog
  A->>V: POST /voice { voiceCode, speed }
  V->>T: listVoices() → validate, engine spelling, gender, locale
  V->>DB: voiceCode or name exists?
  V->>T: getOrCreateAudio(sample)
  T->>E: synthesize
  V->>DB: create (INACTIVE)
  A->>V: GET /voice/:id/sample-audio (on play), then PUT /voice/:id/status ACTIVE
```

Learner audio: caller → `voiceService.getAudios(storedVoiceId, texts)` → one `find` returns the requested active voice or the default → `tts.getOrCreateAudios`.

## 4. Error Handling and Edge Cases

| Case                                                                | Result                                                                                                                     |
| :------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------- |
| Engine down or rate-limited on list, create, sample-changing update | `503 SYS_004` from `tts`; nothing written (AC2, AC6, AC9)                                                                  |
| `voiceCode` malformed (`abc`, `en-US-Aria`)                         | `400` validation, no engine call (AC4a, AC5)                                                                               |
| `voiceCode` well formed but not offered, or not English             | `400 BAD_REQUEST` (AC5)                                                                                                    |
| `voiceCode` in another case (`en-us-arianeural`)                    | accepted, stored as the engine writes it; if that voice is already in the catalog, `409` (AC4a)                            |
| `voiceCode` or `name` already used                                  | `409 DUPLICATE_ENTRY` (pre-check, or the unique index in a race) (AC5, AC5b)                                               |
| Turn off the default                                                | `400 BAD_REQUEST` (AC12)                                                                                                   |
| Make an inactive voice default                                      | `400 BAD_REQUEST` (AC13)                                                                                                   |
| Unknown id on any admin route                                       | `404 NOT_FOUND`                                                                                                            |
| Learner audio with an off or deleted voice id                       | default voice used, `200` (AC17)                                                                                           |
| Learner audio and no active default at all                          | `404 NOT_FOUND` (empty database only)                                                                                      |
| Engine drops a voice already in the catalog                         | the voice stays; its audio fails with `503` when not cached (requirements 5.7)                                             |
| `PUT /voice/:id` with only `voiceCode`                              | `400` (empty update after strip, from the `refine`) (AC10)                                                                 |
| `speed` `1.234` or `pitch` `5.5`                                    | `400` validation (AC5a)                                                                                                    |
| Any field below its floor or above its ceiling                      | `400` from Zod; the model rejects the same value if a write ever bypasses Zod (AC14f)                                      |
| No `name` sent and the engine's name is longer than 50              | `400` asking for a `name`, before the sample is generated (AC5b)                                                           |
| `name` `aria` when `Aria` exists, or engine name already used       | `409 DUPLICATE_ENTRY` (AC5b)                                                                                               |
| Double click on create                                              | Both pass the pre-check; `tts` de-duplicates the synthesis in flight; the unique index keeps one row, the other gets `409` |
| Turn on a voice that is already on while no default exists          | it becomes the default (AC11a)                                                                                             |
| Turn on the first two voices at once                                | one default (section 2.6)                                                                                                  |
| Turn off the only active voice                                      | it is the default, so `400` (AC12)                                                                                         |
| Speed or pitch of an active voice changed                           | new audio from the next request, regenerated lazily (AC9a)                                                                 |
| Voice turned off during a mock test                                 | next audio uses the default voice (AC18a)                                                                                  |
| Sample of a voice turned off after the learner loaded the list      | plays; selecting it answers `404` (AC16, AC18)                                                                             |
| Reseed deleted every voice, accounts keep old ids                   | audio resolves to the new default (AC17)                                                                                   |

No new error code: `BAD_REQUEST`, `DUPLICATE_ENTRY`, `NOT_FOUND`, `SERVICE_UNAVAILABLE` are shared (`02-error-codes.md`).

## 5. Risks and Migration

5.1. **Deploy order.** The new code reads string `status`/`gender`. The throwaway script must run on every database that holds voices (local, and any deployed one) right after the new code is deployed there, and before it is deleted (before deploy, the old code would break on strings). Until it runs, `GET /voice` returns no voices (filter `status: 'ACTIVE'` matches nothing) and audio fails with `404`. The handoff lists the databases it was run on.
5.2. **Response change.** `gender` in voice responses becomes `'FEMALE'`/`'MALE'` instead of `0`/`1` (AC14c); the endpoint contract in `docs/08-integration-contracts/` records it.
5.3. **Edge list availability.** Admin create depends on the unofficial list endpoint; when it fails, create fails with `503` and the admin retries. Learner paths do not call it.
5.4. **Permission rows.** Old databases keep `VOICE:DELETE`, `VOICE:VIEW`, `VOICE:VIEW:ALL`, `VOICE:ACTIVATE:PENDING` rows and lack the new codes until reseeded; a super admin passes every check, so the owner's admin account keeps working. Other admin groups need the new codes assigned (or a reseed).
5.5. **Shared circuit breaker.** The engine list and synthesis go through the same `ResilienceClient` in the Edge adapter, so repeated failures of the list (admin side) can open the breaker for learner synthesis for 30 s. Accepted: the admin list is called rarely, and cached audio keeps playing (tts AC9).

## 6. Tests

- Unit `voice.service.test.ts` (repository and `TTSService` mocked): create (malformed code, dup code, dup code in another case, code stored with the engine's spelling, not in engine, non-English, sample failure saves nothing, defaults from engine, status `INACTIVE`); update (sample only when speed or pitch change, failure leaves the voice unchanged); `setStatus` (idempotent, default cannot be turned off, the first voice turned on becomes default, a later one does not, an already active voice becomes default when none exists); create and update validation (two decimals, integer pitch, name case, engine name taken); `setDefault` (inactive rejected, previous unset); `resolveVoice` (requested, fallback, none).
- Unit `voice.mapper.test.ts`: provider gender mapping.
- Unit `voice.validation.test.ts` (AC14f): for each client field, the boundary values (min, max, just below and above, a third decimal, a fractional pitch, empty and too-long strings, an unknown status) give the same verdict from the Zod schema and from `new Voice(...).validate([field])` (`validateSync` is deprecated in Mongoose 9).
- Unit `validators.util.test.ts`: `hasAtMostDecimals` (1.2, 1.23, 1.234, 0.1 + 0.2 float noise).
- `edge-tts.provider.test.ts`, `fake-tts.provider.ts`: gender constant.
- `speaking-session.service.test.ts`: `create` with an off voice id uses `resolveVoice`.
- The throwaway script gets no automated test (it is not kept). Check by hand before deleting it: run it twice on a copy (second run changes nothing), then read the voices back (strings only, one active default, no `deletedAt` row active).
- Integration `tests/integration/content/voice.test.ts` (fake provider, in-memory Mongo): the admin flow over HTTP (engine list → create → no sample URL in the lists, sample playable while off → turn on → set default → old default off), permissions (each admin route: `401` without a token, `403` with a token holding no voice permission, `403` with a token holding only another voice permission, success with its own permission and with a super admin; learner routes `200` without a token), learner fallback (question audio with an off voice uses the default, `selectedVoiceId` unchanged), query budget of `resolveVoice` (one query).
- Integration tests that seed voices with numbers (`tests/integration/auth/security.test.ts`, `tests/integration/tts/generated-audio.test.ts`, others found by `grep GENDER_KIND`) use the new constants.
- Snapshot `tests/integration/main/__snapshots__/route-inventory.txt` updated (routes added and removed).
