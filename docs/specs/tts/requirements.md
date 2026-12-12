# TTS: Requirements (Backend)

> Repository: `speprove-be` only. The frontend needs no change (AC17).
> Branch: `refactor/tts`, from `main` (after `refactor/file` and `refactor/test-layout`, merged as BE #82, #83).
> Status: **Approved** (step 1, amended after the design review: D2 and D3 of [design.md](./design.md) section 8).

---

## 1. Goal

Make `src/modules/tts/` a capability like `file`: a text-to-speech engine behind one port (Edge now, others later as new adapters) plus the cache of generated audio. Audio is generated lazily, at near-zero cost, with a fixed number of queries per request, and an engine that is slow or down never crashes or stalls the server.

## 2. Context

### 2.1. Current State

2.1.1. TTS is a rented service, not business logic. Today it is spread over three modules:
- `file`: `FileService.generateAndSaveAudio` calls `EdgeTTSProvider` directly (marked `@deprecated Removed by refactor/tts`); `CLOUD_FOLDERS` survives only for TTS callers (also deprecated).
- `tts`: `GeneratedAudioService` (cache by `sha256(normalizedText|voiceId)`, populates `fileId` across modules, writes `lastUsedAt` on every hit), `EdgeTTSProvider` (unofficial `node-edge-tts` endpoint; writes a temp file to `/tmp`, reads it back and parses it with `music-metadata` for a duration nobody uses; no timeout, no circuit breaker, no concurrency limit) and `AzureSpeechProvider` (never used).
- `content/voice`: the `Voice` catalog; activation generates the sample through `file` and pre-warms the mock test instructions.

2.1.2. Import cycles: `GeneratedAudioService` ↔ `VoiceService` (broken with `delay()`), and `VoiceService` → `practice` (`INSTRUCTION_SCRIPTS`, pre-warmed on activation).
2.1.3. Five places need audio: `GET /question/:id/audio`, `GET /vocabulary-suggestion/:id/audio`, `GET /attempt/:id/word-audio`, mock test `getCurrentQuestion` (question and instruction audio) and `GET /voice/:id/sample-audio`. Each audio costs a voice query, a cache query with populate and a write.
2.1.4. `File` no longer stores a URL since `refactor/file`, so the voice list's populate of `sampleAudioFileId` → `url` always yields an empty sample URL.
2.1.5. `src/core/resilience/` already provides `ResilienceClient` (timeout plus circuit breaker), used by `file` (S3) and `notification` (Brevo).

### 2.2. Decisions

2.2.1. **`tts` is a capability, like `file`.** It turns text into audio and caches the result. It knows no voice catalog: callers pass `voiceCode`, speed and pitch. It depends only on `file/public.ts`. This keeps the placement in `docs/specs/architecture-refactor/design.md` ("voice in `content`, `tts` owns no catalog").
2.2.2. **One port, Edge only for now.** `ITTSProvider` has `synthesize(text, { voiceCode, rate, pitch })` and `listVoices()`. The only real adapter is Edge (free); tests use a fake. `AzureSpeechProvider` is removed (never used; git keeps it). No `TTS_PROVIDER` variable yet: it comes with the second adapter. The Azure SDK stays, because `assessment` uses it.
2.2.3. **Microsoft voice names.** A voice stores only `voiceCode`. A future Azure adapter uses the same names, so it will work with existing voices.
2.2.4. **Audio cache keyed by what makes the sound.** Key = hash of the text (trimmed, inner whitespace collapsed, case kept: "US" and "us" are spoken differently), `voiceCode`, speed and pitch. The same audio is shared by every caller. Reusing audio from before this branch is not a goal: old rows are simply never hit.
2.2.5. **Lazy, kept, cheap.** Audio is generated on first use only; nothing is pre-generated. Learner audio is fetched when the learner presses play; only the mock test gets its audio with the question, because the examiner plays it automatically. Generated audio is kept: the set of texts is bounded, each file is about 30 KB, and storage has no egress fee, so a cleanup job and a `lastUsedAt` column would cost more than they save.
2.2.6. **URLs are built, never stored.** The cache row holds `fileId`; the URL comes from `file/public.ts`. Learners download straight from storage or the CDN.
2.2.7. **Generation is light and bounded.** The engine does the computation; the server only waits on the network, holds about 30 KB per synthesis in memory and uploads it. No temp file, no metadata parsing.
2.2.8. **Resilient.** Every engine call goes through `ResilienceClient` (timeout plus circuit breaker, as `file` and `notification` do), a per-instance concurrency limit with a bounded queue, and in-process de-duplication of identical requests. Failures become `AppError`s, never an unhandled rejection. Cached audio keeps playing while the engine is down.
2.2.9. **Instruction scripts stay in `practice/mock-test`, hardcoded.** `content/voice` no longer imports them (no pre-warm).
2.2.10. **Fixed query count.** Audio APIs work in batches, so no path does a query per item (section 4.6).

## 3. User Stories

3.1. As a **learner**, I want every audio to keep playing as before, even if the engine is briefly down, so that my practice is never broken.
3.2. As an **operator**, I want TTS to stay free and light on the server, and an engine outage to fail fast instead of piling up requests, so that the rest of the app keeps running.
3.3. As a **developer**, I want `tts` to be a small capability behind `public.ts`, so that adding a provider later touches only `tts/adapters/`.

## 4. Acceptance Criteria

### 4.1. Port and Adapter

- **AC1.** `ITTSProvider` (`synthesize`, `listVoices`) is the only type the rest of `tts` uses. The Edge adapter is registered outside tests and a fake adapter when `NODE_ENV=test`, so tests never call a real engine. `AzureSpeechProvider` is deleted.
- **AC2.** WHEN `synthesize` succeeds THEN it returns an MP3 buffer (24 kHz, 48 kbit/s, mono) collected in memory from the engine stream: no temp file and no metadata parsing (`music-metadata` is removed if nothing else uses it).
- **AC3.** WHEN `listVoices()` is called THEN it returns `{ voiceCode, name, gender, locale, localeName }[]` from the engine's voice-list API (`localeName` as the engine gives it, e.g. `English (United Kingdom)`).

### 4.2. Resilience and Load

- **AC4.** WHEN the engine does not answer within the timeout (about 10 s) THEN the call fails with `SYS_004 SERVICE_UNAVAILABLE`.
- **AC5.** WHEN the engine fails several times in a row (threshold and cooldown as `CIRCUIT_DEFAULTS`: 5 failures, 30 s) THEN the circuit opens and further misses fail immediately with `503` (`SYS_004`), without calling the engine, until a probe succeeds.
- **AC6.** WHEN more syntheses are needed at once than the per-instance limit THEN the rest wait in a bounded queue; WHEN the queue is full THEN the request fails immediately with `503` instead of waiting.
- **AC7.** WHEN several requests on one instance miss the same key at the same time THEN the engine is called once and all of them get its result.
- **AC8.** WHEN any engine error happens (network, rejected voice, empty audio, timeout, open circuit) THEN it surfaces as an `AppError` with `SYS_004 SERVICE_UNAVAILABLE` (a shared code, per `02-error-codes.md`), nothing is stored, and no unhandled rejection or process crash occurs.
- **AC9.** WHEN the engine is down THEN audio already cached is still served (hits never call the engine).
- **AC10.** WHEN the mock test instruction audio cannot be generated THEN `getCurrentQuestion` still returns the question with `instruction: null`; WHEN the question audio cannot be generated THEN it returns the question with `audioUrl: null` (the frontend already skips playback when it is empty), so the test continues with the text shown.

### 4.3. Audio Cache (`tts`)

- **AC11.** `tts/public.ts` exposes `getOrCreateAudios(items: { text, voiceCode, speed, pitch }[]) → { fileId, audioUrl }[]` (same order as `items`) and a single-item wrapper over it. Hits are read in one query; misses are synthesized in parallel within the limits of AC6, stored through `file.storeBuffer` (`FILE_PURPOSE.TTS_AUDIO`) and inserted.
- **AC12.** The `GeneratedAudio` row holds `cacheKey` (unique), `fileId` (no cross-module `ref`), `text`, `voiceCode` and base timestamps. `normalizedText`, `voiceId`, `lastUsedAt`, `status`, `deletedAt` and their indexes are removed. A hit performs no write. No cross-module populate.
- **AC13.** WHEN two instances miss the same key at once THEN one row survives (unique `cacheKey`), the losing request marks its own uploaded file deleted through `file.markDeleted` and returns the winner's audio; no orphan file is left.
- **AC14.** WHEN a row was created before this branch (old key) THEN it is not hit; the audio is regenerated on first use. No migration script.

### 4.4. `file` Changes

- **AC15.** `file/public.ts` exposes a batched URL lookup (`getPublicUrls(fileIds)`, one query). `FileService.generateAndSaveAudio`, `CLOUD_FOLDERS` and the `EdgeTTSProvider` dependency are removed.

### 4.5. Voice Audio (`content/voice`)

- **AC16.** `Voice.sampleAudioFileId` and the activation pre-warm are removed; activation only flips the status. WHEN `GET /voice` or `GET /voice/default` is called THEN each `sampleAudioUrl` is the cached sample or `''`, read in one batch, and nothing is generated. WHEN `GET /voice/:id/sample-audio` is called (the learner presses play) THEN the sample is generated if missing. Question, vocabulary, word and mock test audio resolve the voice with `VoiceService` and call `tts`.
- **AC17.** The learner-facing endpoints (`GET /voice`, `GET /voice/default`, `GET /voice/:id/sample-audio`, the four audio endpoints, mock test) keep their paths and response shapes; the frontend needs no change.

### 4.6. Performance (query budget)

- **AC18.** One `getOrCreateAudios` batch on cache hits costs one cache query and one URL query, whatever the number of items.

### 4.7. Boundaries, Tests and Docs

- **AC19.** Only `tts/public.ts` is imported from outside `tts`; `tts` imports only `file/public.ts` and `core`; `content/voice` imports nothing from `practice`; no `delay()` and no import cycle involving `tts` or `content/voice`.
- **AC20.** Unit tests next to their file (adapter stream handling, cache key, concurrency limit and de-duplication, error mapping); integration tests in `tests/integration/tts/` (cache flow, race across instances, lazy voice samples), as in `docs/06-testing/01-testing-strategy.md` 4.1.
- **AC21.** Docs updated in the same branch: `AGENTS.md` (adapters line), `docs/specs/architecture-refactor/design.md` (section 4.5), `docs/plan/backlog.md` row 15, `docs/plan/handoff.md`, data dictionary, error codes, test plan.
- **AC22.** `pnpm check`, `pnpm test` and `pnpm build` pass.

## 5. Out of Scope

5.1. An Azure (or any second) adapter and the `TTS_PROVIDER` variable; automatic failover between providers.
5.2. Providers with other voice names (Google Cloud TTS, self-hosted open-source models).
5.3. Cleanup of unused audio (and the `lastUsedAt` column it needs); pre-generating audio.
5.4. Moving synthesis to a background worker (BullMQ) with results over Socket.io.
5.5. Changes to how voices are created, validated, turned on or off, or resolved (the voice catalog has its own ticket).
5.6. Admin-editable instruction scripts (they stay hardcoded constants).
5.7. Sharing the de-duplication across instances through Redis.
5.8. Changing how `assessment` uses Azure for pronunciation assessment.

## 6. Open Questions

6.1. **`speed` vs `rate`:** keep the stored field `speed` (a number such as 1.2, no migration); the adapter maps it to the engine's `rate` string (`+20%`).
