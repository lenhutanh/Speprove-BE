# File: Tasks (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md) (AC1–AC6). Design: [design.md](./design.md).
> Status: **Implemented**.

---

| Done | # | Task | AC |
| :--- | :--- | :--- | :--- |
| [x] | 1 | Write `requirements.md`, `design.md`, and `tasks.md` under `docs/specs/file/` | |
| [x] | 2 | Install `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`, and `file-type`; add `STORAGE` env config group in `src/config/env.config.ts` (endpoint, optional public endpoint, region, path style, credentials, public base URL, 3 bucket names, presign TTLs, timeout) and `QUEUE_NAME.FILE` in `src/core/queue/queue.constants.ts` | AC1, AC5 |
| [x] | 3 | Define `file.constants.ts` (`FILE_STATUS`, `FILE_VISIBILITY`, `FILE_PURPOSE`, `FILE_PURPOSE_RULES` with `downloadDisposition`, `FILE_REJECT_REASON`, `FILE_LIMITS`, `FILE_RESILIENCE`, `FILE_JOB_NAME` — no magic numbers/strings in logic) and redesign `file.model.ts` (flat `File` schema, no discriminators, no `deletedAt`, no `aiAudioUrl`/`transcript`/`url`, indexes for `storageKey`, `{ ownerId, status }`, `{ status, createdAt }`) | AC2, AC3 |
| [x] | 4 | Implement `IStorageProvider`, `S3StorageProvider` (dual internal/presigner `S3Client` when `STORAGE_PUBLIC_ENDPOINT` differs, `requestChecksumCalculation: 'WHEN_REQUIRED'`, `responseChecksumValidation: 'WHEN_REQUIRED'`, purpose-driven `presignGet` headers, `ResilienceClient` wrapping all S3 network calls), and `InMemoryStorageProvider` for `NODE_ENV=test` | AC1, AC5, AC6 |
| [x] | 5 | Implement `FileSignatureDetector` (`file-type` magic bytes on first 8 KB + filename sanitization) and `FileRepository` (atomic conditional updates for `complete` & `claim`, `countPendingByOwner`, `findExpiredOrDeletedCandidates`) | AC2, AC5 |
| [x] | 6 | Implement `FileService` (`initUpload`, `completeUpload`, `getById`, `claimFiles`, `getDownloadUrl`, `getAudioForOwner`, `storeBuffer`, `markDeleted`), `FileController` (with `Cache-Control: no-store` on presigned download responses), `file.validation.ts`, `file.dto.ts`, `file.mapper.ts`, `file.route.ts`, `file.di.ts`, and `src/modules/file/public.ts` | AC2, AC3, AC4, AC5 |
| [x] | 7 | Implement `FileCleanupProducer` (`upsertJobScheduler`) and `FileCleanupConsumer` on `file-queue` (commit `EXPIRED`/`PURGED` in MongoDB before deleting S3 objects), register consumer & scheduler in `src/main/workers.ts` / `src/main/container.ts`, remove `speech.service.ts`, `ffmpeg.provider.ts`, `cloudinary-storage.provider.ts`, and `file.middleware.ts`, and keep minimal `@deprecated` shims so untouched callers (`attempt.service.ts`, `voice.service.ts`, `generated-audio.service.ts`, `forecast.mapper.ts`) compile cleanly | AC3, AC4, AC5 |
| [x] | 8 | Add unit & integration tests (`initUpload`, `completeUpload` size/magic-byte validation & idempotency, `claimFiles` concurrency & ownership, `getDownloadUrl`/`getAudioForOwner` `404` anti-IDOR & `inline` vs `attachment`, `FileCleanupConsumer`, `S3StorageProvider` config); run `pnpm lint`, `pnpm build`, `pnpm deps`, `pnpm test` | AC1–AC6 |
| [x] | 9 | Review fixes: client upload purposes, quota over unclaimed files, avatar URLs through `buildPublicFileUrl` (`account`, `voice-room`, `attempt`), `Cache-Control` on public objects, cleanup keeps objects of files claimed mid-run, remove `getPublicUrl`, `FILE_KIND`, `AUDIO_MIME_TYPES`, the Cloudinary env vars, the `cloudinary`, `multer`, `fluent-ffmpeg` and `streamifier` packages and `ffmpeg` in the Docker image | AC2, AC4, AC5 |

## Known Legacy (for the next branches)

| Left in place | Removed by |
| :--- | :--- |
| `FileService.generateAndSaveAudio` (makes `file` depend on `tts`), `CLOUD_FOLDERS`, voice sample `select: 'url'` in `voice.service.ts` | `refactor/tts` (with `content/voice`) |
| `FileService.findById`, `AudioFileType`; attempt `audioUrl` is empty in history and leaderboard because `attempt.mapper.ts` still reads the removed `File.url` (the `practice history` snapshot records it); speaking audio upload through `initUpload` + `claimFiles` | `refactor/practice` |
| `ImageFileType`, forecast thumbnail (`FORECAST_THUMBNAIL`, uploaded by the client and claimed by `POST /forecast`) | done in `feat/forecast-catalog` |
| Azure pronunciation reads 16 kHz mono PCM WAV, and uploads are now webm/mp3/m4a with no conversion | `refactor/practice` (convert in the scoring job or the Python service) |
