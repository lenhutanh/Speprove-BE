# TTS: Tasks (Backend)

> Repository: `speprove-be` only. Requirements: [requirements.md](./requirements.md). Design: [design.md](./design.md).
> Branch: `refactor/tts` (from `main`). Status: **Implemented**, waiting for the owner's manual check (task 19).
> Rules: tick each task as soon as it is done. Tests of the current behaviour first where a task changes behaviour (testing strategy 4.1). Commits stay local; the owner pushes. No attribution trailer in commits.

---

## 1. Setup

- [x] 1. [BE] Create branch `refactor/tts` from an up-to-date `main` (`git fetch`, check BE #82 and #83 are in).

## 2. Core

- [x] 2. [BE] `src/core/resilience/resilience.client.ts`: optional `bulkhead: { limit, queue }` option, policy `wrap(bulkhead, breaker, timeout)`, re-export `BulkheadRejectedError`; tests in `resilience.client.test.ts` (limit, queue, rejection, queued time not counted against the timeout). (AC6)
- [x] 3. [BE] Error code for an engine outage: reuse `SYS_004 SERVICE_UNAVAILABLE` (shared code, per `02-error-codes.md`); nothing added to `error.constants.ts`. (AC5, AC8)

## 3. `tts` Capability

- [x] 4. [BE] `src/modules/tts/adapters/tts.provider.interface.ts` (`ITTSProvider`, `SynthesizeOptions`, `ProviderVoice`) and `tts.constants.ts` (`TTS_TOKENS`, `TTS_RESILIENCE`, `TTS_AUDIO_FORMAT`, `TTS_MESSAGES`). (AC1)
- [x] 5. [BE] `adapters/edge-tts.provider.ts`: rewrite on `streamAudio` (in-memory buffer, empty audio throws, rate and pitch strings), `listVoices` (Edge voice-list endpoint, mapping of design 2.2), its own `ResilienceClient` with bulkhead and the mapping to `SYS_004`; `edge-tts.provider.test.ts` with the network mocked. Delete `adapters/azure-speech.provider.ts`. Pin `node-edge-tts` to `1.2.12`. (AC1 to AC8)
- [x] 6. [BE] `adapters/fake-tts.provider.ts` (fixed buffer and voice list, switchable failure and delay). (AC1)
- [x] 7. [BE] Slim `generated-audio.model.ts` (`cacheKey`, `fileId` without `ref`, `text`, `voiceCode`); repository `findByCacheKeys`, `findByCacheKey`; delete `generated-audio.type.ts`. (AC12)
- [x] 8. [BE] `tts.util.ts` (normalization with case kept, cache key), `tts.type.ts`, `tts.service.ts` (`TTSService`: one hit query, one URL query, in-flight map, `partial` mode, `findAudios`, duplicate-key race with `file.markDeleted`, stale row regeneration, cleanup of the stored file when the row cannot be written). Delete `generated-audio.service.ts`. Tests next to each file. (AC7, AC9, AC11, AC13, AC14, AC18)
- [x] 9. [BE] `tts.di.ts` (fake when `NODE_ENV=test`, Edge otherwise), `public.ts`; replace `registerGeneratedAudioModule` in `src/main/container.ts`; delete `generated-audio.di.ts`. (AC1, AC19)

## 4. `file`

- [x] 10. [BE] `FileService.getPublicUrls(fileIds)` (one query) with a test; remove `generateAndSaveAudio` and the `EdgeTTSProvider` dependency; delete `adapters/storage/storage.constants.ts`. (AC15)

## 5. Callers and Voice Audio

- [x] 11. [BE] `content/voice`: `getAudio`, `getAudios`, `getSampleAudio` through `TTSService`; samples read with `tts.findAudios` in `getList` and `getDefault` (nothing generated); remove `sampleAudioFileId` (model, mapper, service) and the pre-warm with its `practice` import; `activate` only flips the status. (AC16, AC17, AC19)
- [x] 12. [BE] `content/question` and `content/vocabulary`: audio from `voiceService.getAudio`. (AC11, AC17)
- [x] 13. [BE] `practice/attempt` `getWordAudio`: same. (AC11, AC17)
- [x] 14. [BE] `practice/mock-test` `getCurrentQuestion`: one `voiceService.getAudios([question, instruction?], { partial: true })`; failed instruction → `instruction: null`, failed question audio → `audioUrl: null`. `speaking-session.service.test.ts`. (AC10)
- [x] 15. [BE] Keep the voice seed valid; remove `music-metadata` from `package.json` after `grep` confirms no other import. (AC2)

## 6. Integration Tests, Docs, Checks

- [x] 16. [BE] `tests/integration/tts/generated-audio.test.ts`: miss then hit, race across two service instances leaves no orphan file, `GET /voice` generates nothing until a sample is played. (AC9, AC13, AC16)
- [x] 17. [BE] Docs: `AGENTS.md`, `docs/specs/architecture-refactor/design.md` section 4.5, data dictionary, `backlog.md` row 15, `handoff.md` (run `sync-indexes` once per database after deploy), technical debt 5.7, error codes, test plan. (AC21)
- [x] 18. [BE] `pnpm check`, `pnpm deps`, `pnpm test`, `pnpm build`; fix what fails. (AC19, AC22)
- [ ] 19. [BE] Manual check against a local stack (owner): voice sample in the settings, question audio, a replay creates no new `generatedaudios` row, a mock test plays its instruction and question. (AC10, AC16, AC17)
- [x] 20. [BE] Commits grouped by meaning (core, tts with its callers, docs) for the owner to push and open the pull request.
