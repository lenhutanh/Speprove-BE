# TTS: Design (Backend)

> Repository: `speprove-be` only (frontend: no change, section 3). Requirements: [requirements.md](./requirements.md).
> Status: **Approved** (step 2). Section 8 lists the points that amended the requirements (D2 to D4, accepted).

---

## 1. Overview

`tts` becomes a capability with the same shape as `file`: a port with one real adapter (Edge), a fake for tests, and a small cache table, exposed through `tts/public.ts`. It takes `{ text, voiceCode, speed, pitch }` and returns `{ fileId, audioUrl }`; it never sees a voice id. `content/voice` resolves the voice and calls `tts`.

Every Edge call is wrapped, in this order, by a bulkhead (concurrency limit and bounded queue), a circuit breaker and a timeout, all from `cockatiel` through the existing `ResilienceClient`. Identical misses on one instance share one in-flight promise. Audio callers use one batched call, so a request costs a fixed number of queries.

Alternatives considered and rejected: moving `Voice` into `tts` (it only existed to break the voice-id lookup cycle, which the new cache key removes); caching at each caller (five copies of the same logic, no sharing); synthesizing in a BullMQ worker (needs a frontend change; synthesis is network-bound and cheap on the server).

## 2. Backend Changes

### 2.1. Module Layout

```
src/modules/tts/
├── adapters/
│   ├── tts.provider.interface.ts   ITTSProvider, ProviderVoice, SynthesizeOptions
│   ├── edge-tts.provider.ts        EdgeTTSProvider (rewritten, owns its resilience)
│   └── fake-tts.provider.ts        FakeTTSProvider (NODE_ENV=test)
├── generated-audio.model.ts        slimmed (2.3)
├── generated-audio.repository.interface.ts / .repository.ts
├── tts.constants.ts                TTS_TOKENS, TTS_RESILIENCE, TTS_AUDIO_FORMAT, TTS_MESSAGES
├── tts.type.ts                     TTSAudioRequest, TTSAudioResult, TTSAudioOptions
├── tts.util.ts                     normalizeTTSText, buildTTSCacheKey
├── tts.service.ts                  TTSService: audio cache (batch, in-flight, duplicate-key race); replaces GeneratedAudioService
├── tts.di.ts                       registerTTSModule (replaces generated-audio.di.ts)
└── public.ts                       TTSService, types

src/modules/content/voice/
└── voice.service.ts                getAudio, getAudios, getSampleAudio: resolve the voice, then call `TTSService`
```

Removed: `adapters/azure-speech.provider.ts`, `generated-audio.service.ts`, `generated-audio.type.ts`, `generated-audio.di.ts`. The Azure SDK stays in `package.json` (`assessment` uses it). `music-metadata` is removed from `package.json` (only the old Edge adapter used it).

### 2.2. Port and Edge Adapter (AC1 to AC3)

```ts
export type SynthesizeOptions = { voiceCode: string; rate: number; pitch: number }
export type ProviderVoice = {
  voiceCode: string // 'en-GB-SoniaNeural'
  name: string // 'Sonia'
  gender: 'female' | 'male' // voices with another gender are left out
  locale: string // 'en-GB'
  localeName: string // 'English (United Kingdom)'
}
export interface ITTSProvider {
  synthesize(text: string, options: SynthesizeOptions): Promise<Buffer> // MP3, 24 kHz, 48 kbit/s, mono
  listVoices(): Promise<ProviderVoice[]>
}
```

- `rate` is a multiplier (1 = normal) and `pitch` a percentage, both numbers; the stored `speed` maps to `rate` one to one (requirement 6.1). The Edge adapter turns them into Edge strings (`+20%`, `-5%`).
- Like the S3 and Brevo adapters, `EdgeTTSProvider` owns its `ResilienceClient` (2.6) and runs both methods through it; any failure (engine error, open circuit, full bulkhead, timeout) is thrown as `AppError(SERVICE_UNAVAILABLE)` (SYS_004). `FakeTTSProvider` has no resilience.
- Rate limit measured on 2026-12-12 from one IP: 3 back-to-back or 3 parallel calls succeed (about 0.5 to 0.9 s each), the 4th back-to-back call gets HTTP 429, and after a burst even calls 2 s apart got 429 for a while. Hence `CONCURRENCY: 3`; a 429 counts as a failure, so repeated 429s open the circuit and stop the calls for 30 s.
- `synthesize` uses `EdgeTTS.streamAudio(text)` (node-edge-tts 1.2.12) and collects the `Buffer` chunks in memory. No temp file, no metadata parsing. An empty result throws.
- `listVoices` fetches the Edge voice list (`https://speech.platform.bing.com/consumer/speech/synthesize/readaloud/voices/list`, with the trusted client token and `Sec-MS-GEC` values that node-edge-tts computes for synthesis). Checked on 2026-12-13: 315 voices, 47 English across 14 locales. Each item has `ShortName`, `Gender` (`Female`/`Male`), `Locale`, `LocaleName`. The adapter maps `ShortName` → `voiceCode`, derives `name` from `ShortName` (strip the locale prefix and the `Neural` suffix: `en-US-AndrewMultilingualNeural` → `AndrewMultilingual`), maps `Female`/`Male` to the two genders a voice can store (other voices are left out), copies `Locale` and `LocaleName`.
- `FakeTTSProvider` returns a small fixed buffer and a fixed voice list. Tests can make it fail or delay.
- `tts.di.ts` registers `TTS_TOKENS.ITTSProvider` as `FakeTTSProvider` when `env.NODE_ENV === 'test'`, `EdgeTTSProvider` otherwise (same switch as `file.di.ts`). No env variable.

### 2.3. `GeneratedAudio` Model (AC12, AC14)

```ts
const generatedAudioSchema = createBaseSchema({
  cacheKey: { type: String, required: true, unique: true },
  fileId: { type: Schema.Types.ObjectId, required: true }, // no ref: File belongs to `file`
  text: { type: String, required: true },
  voiceCode: { type: String, required: true }
})
```

- Removed: `SOFT_DELETE_FIELDS`, `status`, `normalizedText`, `voiceId`, `lastUsedAt`, their indexes and the `{ normalizedText, voiceId }` index.
- `cacheKey = sha256(JSON.stringify([text, voiceCode, speed, pitch]))` where `text` is trimmed and inner whitespace collapsed. **Case is kept** (section 8, D3).
- Repository (`IGeneratedAudioRepository extends IBaseRepository`): `findByCacheKeys(keys: string[])` (one `$in` query), `create` (base), `findByCacheKey(key)`.
- Old rows (old key format, old fields) stay in the collection and are never hit. Old indexes are dropped by running `pnpm db:sync-indexes` once per database after deploy.

### 2.4. `TTSService` and `tts/public.ts` (AC4 to AC14)

```ts
type TTSAudioRequest = { text: string; voiceCode: string; speed: number; pitch: number }
type TTSAudioResult = { fileId: string; audioUrl: string }

getOrCreateAudios(items: TTSAudioRequest[], options?: { partial?: boolean }): Promise<(TTSAudioResult | null)[]>
getOrCreateAudio(item: TTSAudioRequest): Promise<TTSAudioResult>
findAudios(items: TTSAudioRequest[]): Promise<(TTSAudioResult | null)[]> // cached only, never calls the engine
```

`getOrCreateAudios`:

1. Normalize each text, compute each key, de-duplicate keys (results are mapped back to the input order).
2. `generatedAudioRepository.findByCacheKeys(keys)`: one query.
3. Hits: `fileService.getPublicUrls(fileIds)`: one query (2.5). No write on a hit. A row whose file is gone is regenerated and the row is pointed at the new file.
4. Misses: for each key, reuse `inFlight.get(key)` if present, else start the creation and store the promise in `inFlight` until it settles (AC7). All misses run in parallel; the bulkhead limits how many reach the engine (AC6).
5. Creation: `provider.synthesize(text, { voiceCode, rate: speed, pitch })` → `fileService.storeBuffer(buffer, { purpose: TTS_AUDIO, originalName: 'audio.mp3', mimeType: 'audio/mpeg' })` → `generatedAudioRepository.create(...)`. On a duplicate key error (`11000`) from another instance: read the winner, and only if its URL resolves, `fileService.markDeleted([ownFileId])` and return the winner (AC13). On any other write error: `markDeleted([ownFileId])`, then rethrow.
6. Errors: the adapter already throws SYS_004 (2.2; AC5, AC8). With `partial: true`, a failed item becomes `null` (logged at `warn`) and the others are still returned; without it, the first failure is thrown.

`getOrCreateAudio` calls `getOrCreateAudios([item])` and returns the single result. `TTSService` imports only `file/public.ts` and `core`.

### 2.5. `file` Changes (AC15)

- `FileService.getPublicUrls(fileIds: string[]): Promise<Map<string, string>>`: one query (`findReadyPublicByIds`: `READY` + `PUBLIC`, only `storageKey`), builds each URL with `buildPublicFileUrl(storageKey)`.
- Removed: `generateAndSaveAudio`, the `EdgeTTSProvider` constructor parameter and import, `adapters/storage/storage.constants.ts` (`CLOUD_FOLDERS`, no other user).

### 2.6. `core` Changes

- `ResilienceClientOptions` gains an optional `bulkhead?: { limit: number; queue: number }`. When set, the policy is `wrap(bulkhead(limit, queue), breaker, timeout)`: the bulkhead is outermost, so waiting in the queue does not count against the timeout or the breaker. `BulkheadRejectedError` is re-exported. Existing callers (`file`, `notification`) are unchanged.
- `TTS_RESILIENCE = { SERVICE_NAME: 'tts', TIMEOUT_MS: 10_000, CONCURRENCY: 3, QUEUE: 50 }`; breaker uses `CIRCUIT_DEFAULTS` (5 consecutive failures, 30 s).
- Error codes follow the rule of `02-error-codes.md` (reuse a shared code, add one only for a case specific to the domain): an engine outage reuses `SYS_004 SERVICE_UNAVAILABLE` (503) with the message "Text-to-speech is temporarily unavailable". No new code.

### 2.7. `content/voice` (AC16)

- **Model:** remove `sampleAudioFileId` and its index. Existing documents keep the old field on disk; the schema ignores it and `sync-indexes` drops its index.
- **Activation:** only flips the status; no sample generation, no pre-warm, so no import of `practice`.
- **Audio:** `getAudio(voiceId, text)` and `getAudios(voiceId, texts, options)` look up the active voice (`findActiveById`) and call `tts` with its `voiceCode`, speed and pitch.
- **Sample URLs:** `GET /voice` and `/default` read only: one `tts.findAudios` for all listed voices (2 queries, no engine call); a sample not generated yet is `sampleAudioUrl: ''`. `GET /:id/sample-audio` calls `tts.getOrCreateAudio`; the frontend calls it when the learner presses play on a voice without a URL (`AudioPlayer.resolveUrl`, in the settings tab and the mock-test selector).
- **When audio is made:** all audio is generated on first need. Learner-triggered audio (voice sample, question, vocabulary, word) is generated when the learner asks for it. Mock test audio is generated when the question is fetched, because the examiner plays it automatically; only the current question and its instruction, never the whole test in advance.

### 2.8. Callers

| Caller | Today | After |
| :--- | :--- | :--- |
| `content/question` `getQuestionAudio` | `generatedAudioService.getOrCreate({ text, voiceId })` | `voiceService.getAudio(voiceId, text)` |
| `content/vocabulary` `getVocabularyAudio` | same | same as question |
| `practice/attempt` `getWordAudio` | same | same as question |
| `practice/mock-test` `getCurrentQuestion` | up to 2 sequential `getOrCreate` | one `voiceService.getAudios(voiceId, [question, instruction?], { partial: true })`; failed instruction → `instruction: null`, failed question audio → `audioUrl: null` (section 8, D2) |

`INSTRUCTION_SCRIPTS` stays in `practice/mock-test/speaking-session.constants.ts`. `practice` keeps importing `VoiceService` directly (section 8, D4); every import of `tts` goes through `tts/public.ts`.

### 2.9. Query Budget (AC18)

| Path (cache hits) | Queries |
| :--- | :--- |
| `getOrCreateAudios` / `findAudios` batch | `generatedaudios $in` 1 + `files $in` 1, whatever the number of items |
| `GET /voice` | voices 1 + batch 2 = **3** |
| Question, vocabulary audio | entity 1 + voice 1 + batch 2 |
| Mock test `getCurrentQuestion` | existing session and question queries + voice 1 + batch 2, whatever the number of audios |

Checked in `tts.service.test.ts` (one cache query and one URL query per batch).

## 3. Frontend Changes

None. Evidence: `use-mock-test-session.ts` already checks `questionData.question?.audioUrl` before playing and `instruction` is typed `string | null`; `sampleAudioUrl` is optional in `VoiceType` and `AudioPlayer` calls `resolveUrl` when the URL is empty.

## 4. Data Flow

```mermaid
sequenceDiagram
  participant C as Caller (question / mock test / voice)
  participant V as content/voice
  participant T as tts
  participant F as file
  participant E as Edge
  C->>V: getAudios(voiceId, texts)
  V->>V: findActiveById (1 query)
  V->>T: getOrCreateAudios(items)
  T->>T: keys, de-dup
  T->>T: generatedaudios $in (1 query)
  T->>F: getPublicUrls(hit fileIds) (1 query)
  alt miss
    T->>T: in-flight map (same key → same promise)
    T->>E: synthesize (bulkhead → breaker → timeout)
    E-->>T: MP3 (~30 KB)
    T->>F: storeBuffer → { id, url }
    T->>T: insert row (duplicate → markDeleted own file, read winner)
  end
  T-->>C: { fileId, audioUrl }[]
```

## 5. Error Handling and Edge Cases

| Case | Behaviour |
| :--- | :--- |
| Edge slow | Timeout 10 s, `SERVICE_UNAVAILABLE` |
| Edge down or rate-limiting (429) | 5 failures open the circuit for 30 s; misses fail at once with `SERVICE_UNAVAILABLE`; hits keep working |
| Burst of misses | 3 run, 50 wait, the rest fail at once with `SERVICE_UNAVAILABLE` |
| Same text requested by many users at once | One synthesis per instance (in-flight map); across instances the unique key keeps one row and losers delete their file |
| Cache row cannot be written | The stored file is marked deleted, the error is thrown |
| Cached row whose file is gone | Regenerated on next use |
| Mock test audio fails | `instruction` / `audioUrl` is `null`; the test continues |

## 6. Risks and Migration

6.1. **Edge is unofficial.** Both the synthesis WebSocket and the voice-list endpoint can change or be blocked without notice, and Edge rate-limits per IP; the breaker limits the damage and the port keeps a second adapter one file away. The voice-list call reuses node-edge-tts's token helpers from `node-edge-tts/dist/drm`, an internal path, so the version is pinned (`1.2.12`).
6.2. **Per-instance state** (in-flight map, bulkhead): with several instances, the limits apply per instance.
6.3. **Old data.** `generatedaudios` keeps rows with the old key and fields (never hit), `voices` keeps `sampleAudioFileId` on disk. `sync-indexes` must run once per database to drop the obsolete indexes; no data script.
6.4. **First-use latency.** After deploy every audio is generated again on first use (about 1 s each, free with Edge).

## 7. Tests and Docs

- Unit: `edge-tts.provider.test.ts` (rate and pitch strings, stream collection, empty audio, open circuit, SYS_004, voice list mapping), `tts.util.test.ts` (key normalization), `tts.service.test.ts` (batch query count, de-dup, in-flight sharing, partial mode, duplicate-key race, stale row, failed write cleanup), `resilience.client.test.ts` (bulkhead option), `speaking-session.service.test.ts` (current question audio, failure to `null`).
- Integration: `tests/integration/tts/generated-audio.test.ts` (miss then hit, race across two service instances, lazy `GET /voice`).
- Docs (AC21): as listed in the requirements.
- Checks: `pnpm check`, `pnpm deps`, `pnpm test`, `pnpm build`.

## 8. Differences from the Approved Requirements (accepted)

- **D2. Mock test question audio.** A failed question audio returns `audioUrl: null` instead of 503: the frontend already skips playback when it is empty, so the test continues with the text shown, as for the instruction.
- **D3. Text case in the cache key.** The old code lowercased text before hashing, so "US" and "us", or "May" and "may", shared one audio although they are spoken differently. The new key keeps case and only normalizes whitespace.
- **D4. `content/public.ts`.** Not created here: by the board's rule it belongs to the content ticket. `practice` and `account` keep their existing direct import of `VoiceService`; the boundary rule (AC19) is met for `tts`.
