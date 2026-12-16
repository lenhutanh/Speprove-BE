# File: Requirements (Backend)

> Repository: `speprove-be`. Branch: `refactor/file` (to be branched from `refactor/notification` or `main`).
> Status: **Implemented**.

---

## 1. Goal

Refactor `src/modules/file/` into a clean, stateless, S3-compatible file management module with a strict `public.ts` boundary. Eliminate server upload bottlenecks by moving to direct-to-storage presigned `PUT` uploads (defaulting to Cloudflare R2 while remaining 100% portable to SeaweedFS or AWS S3 via environment configuration alone), remove audio transcoding (`ffmpeg`) and TTS business leakage from `file`, redesign the `File` data model, and enforce production resilience, security validation, and multi-instance safety.

## 2. Context

### 2.1. Current State

2.1.1. `FileService.uploadFile` (`src/modules/file/file.service.ts`) accepts file buffers through Express/Multer into server RAM, writes temporary files to `/tmp` using `Date.now()` (collision-prone), spawns `ffmpeg` (`SpeechService.convertToDual`) to produce both a 16 kHz mono WAV and an MP3, and uploads both to Cloudinary synchronously inside the HTTP request.
2.1.2. `FileService.generateAndSaveAudio` couples `file` directly to `EdgeTTSProvider` (`tts` module concern).
2.1.3. `file.model.ts` uses Mongoose discriminators (`AudioFile`, `ImageFile`) with AI/TTS-specific fields (`aiAudioUrl`, `aiStorageKey`, `transcript`), static `url`, `SOFT_DELETE_FIELDS` (`deletedAt`), and folder-based paths (`PURPOSE_TO_FOLDER`).
2.1.4. `src/modules/file/public.ts` does not exist. Four external files currently import `FileService`, `file.model`, or `storage.constants`: `attempt.service.ts`, `voice.service.ts`, `generated-audio.service.ts`, and `forecast.mapper.ts`.
2.1.5. There is no `ResilienceClient` protection on storage network calls, no pending-upload quota per user, and no lifecycle cleanup job for orphaned/unclaimed uploads.

### 2.2. Decisions

2.2.1. **Provider-agnostic S3-compatible storage (`IStorageProvider` / `S3StorageProvider`).**
- Use `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` behind an internal `IStorageProvider` interface (`presignPut`, `presignGet`, `headObject`, `readRange`, `copyObject`, `putObject`, `deleteObject`). Public URLs are built by `buildPublicFileUrl` from `STORAGE_PUBLIC_BASE_URL`, not by the provider.
- Configure exclusively through env vars (`STORAGE_ENDPOINT`, optional `STORAGE_PUBLIC_ENDPOINT` falling back to `STORAGE_ENDPOINT` for Docker/SeaweedFS presigning, `STORAGE_REGION`, `STORAGE_FORCE_PATH_STYLE`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, `STORAGE_PUBLIC_BASE_URL`, `STORAGE_BUCKET_QUARANTINE`, `STORAGE_BUCKET_PRIVATE`, `STORAGE_BUCKET_PUBLIC`). Switching between Cloudflare R2, SeaweedFS, and AWS S3 requires **zero code changes**.
- Set `requestChecksumCalculation: 'WHEN_REQUIRED'` and `responseChecksumValidation: 'WHEN_REQUIRED'` on `S3Client` so presigned `PUT` URLs remain clean and compatible with browser CORS uploads on Cloudflare R2 and other S3-compatible stores.
- Infrastructure (R2 dashboard / Terraform / SeaweedFS init) provisions the 3 buckets, CORS rules, and 1-day quarantine expiration lifecycle; application code never creates buckets on startup.

2.2.2. **Three-bucket zero-trust isolation with flat keys.**
- **`quarantine` bucket:** Staging target for untrusted browser `PUT` uploads. Configured with CORS `PUT` and a 1-day auto-expiration lifecycle rule. Never readable by end users.
- **`private` bucket:** Verified private files (e.g., learner `SPEAKING_AUDIO`, future `CHAT_ATTACHMENT`). Accessed exclusively via short-lived presigned `GET` URLs issued after authorization checks.
- **`public` bucket:** Verified public media (e.g., `AVATAR`, `FORECAST_THUMBNAIL`, `TTS_AUDIO`), served directly via `STORAGE_PUBLIC_BASE_URL` (CDN / `r2.dev`).
- **Flat `storageKey`:** Drop `PURPOSE_TO_FOLDER` completely. Every file uses a flat key `{uuid}.{ext}` consistent across `quarantine` and its destination bucket (`private`/`public`).

2.2.3. **Two-step direct upload (`initUpload` → `complete`) & `purpose`-driven rules.**
- **`POST /api/v1/file/uploads` (`initUpload`):** Accepts only the purposes a client may upload (`CLIENT_UPLOAD_PURPOSES`: `AVATAR`, `SPEAKING_AUDIO`, `CHAT_ATTACHMENT`, `FORECAST_THUMBNAIL` (since `feat/forecast-catalog`; the forecast route that claims it needs `FORECAST:CREATE`); `TTS_AUDIO` is created by the server), validates the type and size from `FILE_PURPOSE_RULES`, checks the unclaimed quota (`PENDING_UPLOAD` plus `READY` with `claimedAt: null` < `MAX_UNCLAIMED_PER_USER`), creates a `File` record (`PENDING_UPLOAD`), and returns a short-lived presigned `PUT` URL to `quarantine` signing `Content-Type` and `Content-Length`.
- **`POST /api/v1/file/:id/complete`:** Idempotent for finalized states (`READY`, `REJECTED`). For `PENDING_UPLOAD`:
  1. Calls `headObject` on `quarantine` to verify existence and actual `sizeBytes` ≤ `maxSizeBytes`. The presigned `PUT` signs `Content-Length`, so the store itself refuses a body of another size.
  2. Calls `readRange` (first 8 KB) and verifies magic bytes (`file-type`) against the `purpose`'s `allowedMimeTypes`.
  3. On pass: `copyObject` from `quarantine` to `private` or `public` (per `visibility`) with server-set metadata (`Content-Type` from the detected type; `public` objects also get `Cache-Control: public, max-age=31536000, immutable`, safe because a key is never overwritten), atomically transitions DB status to `READY` via state-conditional update (`status: 'PENDING_UPLOAD'`), and issues a best-effort `deleteObject` on `quarantine` (failures are logged and left to the 1-day lifecycle rule).
  4. On validation failure: atomically transitions DB status to `REJECTED` with `rejectReason` and issues best-effort `deleteObject` on `quarantine`.

2.2.4. **Single-source-of-truth `File` model (no discriminators, no legacy migration).**
- Legacy Cloudinary data migration is **not** required.
- Drop `AudioFile`/`ImageFile` discriminators, `aiAudioUrl`, `aiStorageKey`, `transcript`, `url`, `deletedAt`, and `ffmpeg` transcoding (`SpeechService`). Audio decoding to 16 kHz mono PCM is the responsibility of downstream consumers (Python `/qc`, `/analyze`) at processing time.
- `File` schema (`files` collection):
  - `ownerId` (`ObjectId`, ref `Account`, optional for system/TTS files)
  - `purpose` (`string`, required — e.g. `SPEAKING_AUDIO`, `AVATAR`, `FORECAST_THUMBNAIL`, `TTS_AUDIO`, extensible for lightweight `CHAT_ATTACHMENT` later)
  - `visibility` (`'PUBLIC' | 'PRIVATE'`, required)
  - `status` (`'PENDING_UPLOAD' | 'READY' | 'REJECTED' | 'EXPIRED' | 'DELETED'`, required)
  - `storageKey` (`string`, required, unique)
  - `originalName` (`string`, required, sanitized)
  - `mimeType` (`string`, required)
  - `sizeBytes` (`number`, required, min 0)
  - `checksumSha256` (`string`, optional)
  - `rejectReason` (`string`, optional)
  - `claimedAt` (`Date | null`, default `null`)
  - Indexes: `{ storageKey: 1 }` (`unique: true`), `{ ownerId: 1, status: 1 }`, `{ status: 1, createdAt: 1 }`.

2.2.5. **Module boundary (`public.ts`), `claim` pattern, and temporary compatibility.**
- Expose clean module APIs in `src/modules/file/public.ts`:
  - `claimFiles(ownerId, purpose, fileIds)` — atomic/conditional update (`status: 'READY'`, `claimedAt: null`, matching `ownerId` & `purpose`; idempotent if already claimed by the same owner and purpose).
  - `getDownloadUrl(fileId, options?)` / `getAudioForOwner(fileId, ownerId)` — returns presigned `GET` URL for `PRIVATE` files (enforcing ownership/authorization, returning `404` for foreign/missing files) or `STORAGE_PUBLIC_BASE_URL + storageKey` for `PUBLIC` files.
  - `storeBuffer(buffer, { purpose, originalName, mimeType, ownerId? })` — for internal server-side producers such as `tts` (later).
  - `markDeleted(fileIds)` — marks files `DELETED` so cleanup removes them from storage.
  - `buildPublicFileUrl(storageKey)` and `PUBLIC_FILE_URL_SELECT` — the only way other modules turn a populated public file (for example an avatar) into its URL. The `File` document stores no URL.
- Do **not** refactor business logic inside `practice`, `content`, or `tts` in this ticket. Keep minimal `@deprecated` compatibility shims/type aliases where needed so existing callers (`attempt.service.ts`, `voice.service.ts`, `generated-audio.service.ts`, `forecast.mapper.ts`) continue to compile cleanly (`tsc`) until their own refactor tickets.

2.2.6. **Resilience, cleanup, and multi-instance safety.**
- Wrap all S3 network operations (`headObject`, `readRange`, `copyObject`, `deleteObject`, `putObject`) with `ResilienceClient` (timeout + `AbortSignal` + circuit breaker via `ResilienceRegistry`).
- `complete` and `claim` use MongoDB atomic conditional updates to remain safe under concurrent requests across multiple API instances.
- `FileCleanupJob` runs as a single-leader BullMQ repeatable job (`upsertJobScheduler`) to mark stale `PENDING_UPLOAD` and unclaimed `READY` files (and `DELETED` files) as `EXPIRED`/`DELETED` in MongoDB before deleting their objects from R2/S3.
- Provide an `InMemoryStorageProvider` (or mockable `IStorageProvider`) for `NODE_ENV=test` so unit/integration tests run without live R2/S3 credentials.

### 2.3. Changes That Reach the Client (to be approved)

| # | Change | Why |
| :--- | :--- | :--- |
| C1 | Add `POST /api/v1/file/uploads` (`{ fileName, contentType, sizeBytes, purpose }`) | Issues a presigned `PUT` URL to `quarantine` so clients upload directly to R2/S3 without streaming through Node.js |
| C2 | Add `POST /api/v1/file/:id/complete` and `GET /api/v1/file/:id` | Validates uploaded file (size + magic bytes), promotes to `private`/`public`, and returns `FileResponse` |
| C3 | Remove the multipart upload endpoints `POST /file/upload-audio` and `POST /file/upload-image` | Replaces server-proxied Multer + `ffmpeg` uploads |

## 3. Acceptance Criteria

- **AC1.** Provider Portability: `S3StorageProvider` implements `IStorageProvider` using `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` with env-driven configuration (`STORAGE_ENDPOINT`, optional `STORAGE_PUBLIC_ENDPOINT`, `STORAGE_REGION`, `STORAGE_FORCE_PATH_STYLE`, `requestChecksumCalculation: 'WHEN_REQUIRED'`) and no vendor-specific R2/AWS/SeaweedFS APIs.
- **AC2.** Direct Upload & Validation: `POST /api/v1/file/uploads` accepts only client purposes and enforces `purpose` rules (type, max size, unclaimed quota) and returns a signed `PUT` URL to `quarantine` using a flat `{uuid}.{ext}` key. `POST /api/v1/file/:id/complete` verifies actual size via `headObject` and magic bytes via `readRange` (`file-type`), promotes valid files to `private`/`public`, rejects invalid files, and is idempotent.
- **AC3.** Clean Model & Removal of Audio Transcoding: `File` model matches §2.2.4 with no discriminators, no `ffmpeg`/`SpeechService`, no `EdgeTTSProvider` dependency, and no `PURPOSE_TO_FOLDER`.
- **AC4.** Module Boundary & Safe Coexistence: `src/modules/file/public.ts` exposes `claimFiles`, `getDownloadUrl`, `getAudioForOwner`, `storeBuffer`, and `markDeleted`; existing callers outside `file` still compile without altering their business logic.
- **AC5.** Multi-instance Safety & Resilience: `complete` and `claimFiles` use atomic MongoDB conditional updates; storage network calls use `ResilienceClient` with `AbortSignal` timeouts; `FileCleanupJob` runs via BullMQ `upsertJobScheduler` and cleans expired/unclaimed/deleted objects safely.
- **AC6.** Quality Gates: `pnpm lint`, `pnpm build`, `pnpm deps`, and `pnpm test` (using `InMemoryStorageProvider` in test env) pass.

## 4. Out of Scope

- Migrating legacy Cloudinary `File` documents or `Attempt` audio URLs.
- Refactoring `practice/attempt`, `content/voice`, `content/forecast`, or `tts` internals to adopt `file/public.ts` (tracked in their respective module tickets).
- Frontend (`speprove-fe`) upload UI integration and Scoring Pipeline v2 (`/qc`, `/analyze` 16 kHz mono decoding).
- Virus scanning (ClamAV) and archive bomb inspection (ZIP/Office files are not permitted purposes).
- Socket.io `@socket.io/redis-adapter` / `@socket.io/redis-emitter` multi-instance wiring (belongs to `core/realtime` / `PERF` worker split).
