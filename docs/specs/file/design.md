# File: Design (Backend)

> Repository: `speprove-be`. Requirements: [requirements.md](./requirements.md).
> Status: **Implemented**.

---

## 1. Approach

### 1.1. Module layout (`src/modules/file/`)

- `file.constants.ts`: `FILE_STATUS`, `FILE_VISIBILITY`, `FILE_PURPOSE`, `FILE_PURPOSE_RULES`, `FILE_REJECT_REASON`, `FILE_JOB_NAME`, `FILE_LIMITS`, `FILE_RESILIENCE`.
- `file.model.ts`: Single flat `File` schema (`files` collection, no discriminators, no `deletedAt`), plus `@deprecated` type aliases (`AudioFileType`, `ImageFileType`) for non-file callers until their own refactor tickets.
- `file.repository.interface.ts`, `file.repository.ts`: `createWithKey`, `findByIdAndOwner`, `countUnclaimedByOwner`, `transitionFromPending`, `findManyByIds`, `claimManyUnclaimed`, `markDeletedMany`, `findCleanupCandidates`, `expireUnclaimed`, `deletePurgedByIds`.
- `file.dto.ts`, `file.mapper.ts`, `file.validation.ts` (Zod schemas).
- `adapters/storage/`:
  - `storage.provider.interface.ts` (`IStorageProvider` + `PresignedPutResult`)
  - `s3-storage.provider.ts` (`S3StorageProvider` using `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`)
  - `in-memory-storage.provider.ts` (`InMemoryStorageProvider` for `NODE_ENV=test`)
- `validation/file-signature.detector.ts`: Magic-byte inspection via `file-type` (`fileTypeFromBuffer`) on the first 8 KB + filename sanitization.
- `jobs/file-cleanup.producer.ts`, `jobs/file-cleanup.consumer.ts`: BullMQ repeatable cleanup job (`upsertJobScheduler`).
- `file.service.ts`, `file.controller.ts`, `file.route.ts`, `file.di.ts`, `public.ts`.
- **Removed:** `speech.service.ts`, `adapters/media/ffmpeg.provider.ts`, `adapters/storage/cloudinary-storage.provider.ts`, `file.middleware.ts` (Multer).

### 1.2. Storage configuration & `S3StorageProvider`

- Add `STORAGE` group in `src/config/env.config.ts`:
  - `STORAGE_ENDPOINT` (optional URL; empty for AWS S3, set for R2/SeaweedFS), `STORAGE_PUBLIC_ENDPOINT` (optional URL; defaults to `STORAGE_ENDPOINT`), `STORAGE_REGION` (default `'auto'`), `STORAGE_FORCE_PATH_STYLE` (default `true`), `STORAGE_ACCESS_KEY` (`external`), `STORAGE_SECRET_KEY` (`external`), `STORAGE_PUBLIC_BASE_URL` (`external`).
  - `STORAGE_BUCKET_QUARANTINE`, `STORAGE_BUCKET_PRIVATE`, `STORAGE_BUCKET_PUBLIC`.
  - `STORAGE_PRESIGN_PUT_TTL_SEC` (default `300`), `STORAGE_PRESIGN_GET_TTL_SEC` (default `900`), `STORAGE_TIMEOUT_MS` (default `10_000`).
- Inside `S3StorageProvider`:
  - Build `internalClient` on `STORAGE_ENDPOINT` for server-to-storage calls (`headObject`, `readRange`, `copyObject`, `deleteObject`, `putObject`).
  - Build `presignerClient` on `STORAGE_PUBLIC_ENDPOINT ?? STORAGE_ENDPOINT` for `presignPut` and `presignGet` (S3 v4 signatures bind the `Host` header, so browser-facing URLs must be signed with the public host when running behind Docker/SeaweedFS).
  - Configure both with `requestChecksumCalculation: 'WHEN_REQUIRED'` and `responseChecksumValidation: 'WHEN_REQUIRED'` so presigned `PUT` URLs do not inject extra checksum query parameters that break browser CORS uploads on Cloudflare R2.
  - Wrap every network operation (`headObject`, `readRange`, `copyObject`, `deleteObject`, `putObject`) with `ResilienceClient` from `ResilienceRegistry` (`serviceName: 'storage'`), passing `context.signal` to AWS SDK `{ abortSignal: signal }`.

### 1.3. Upload & Complete flow (2-step zero-trust)

```mermaid
sequenceDiagram
    autonumber
    actor C as Client (FE)
    participant API as FileController / FileService
    participant DB as MongoDB (files)
    participant S3 as R2 / S3 (quarantine -> private/public)

    C->>API: POST /api/v1/file/uploads ({ fileName, contentType, sizeBytes, purpose })
    API->>API: Validate client purpose, MIME/ext, sizeBytes <= maxSizeBytes
    API->>DB: Count PENDING_UPLOAD + unclaimed READY by ownerId (< MAX_UNCLAIMED_PER_USER)
    API->>DB: Create File (status: PENDING_UPLOAD, key: {fileId}.{ext})
    API->>API: presignPut(quarantine, key, contentType, sizeBytes, 300s)
    API-->>C: 201 { fileId, upload: { method: 'PUT', url, headers, expiresAt } }

    C->>S3: PUT quarantine/{key} (Direct upload)

    C->>API: POST /api/v1/file/:id/complete
    API->>DB: Find File by { _id, ownerId } (else 404)
    alt Already READY or REJECTED
        API-->>C: 200 FileResponse (idempotent)
    else PENDING_UPLOAD
        API->>S3: headObject(quarantine, key)
        API->>S3: readRange(quarantine, key, 0..8191) -> file-type check
        alt Size or Magic Bytes Invalid
            API->>DB: Conditional update PENDING_UPLOAD -> REJECTED (rejectReason)
            API->>S3: Best-effort deleteObject(quarantine, key)
            API-->>C: 200 FileResponse (REJECTED)
        else Valid
            API->>S3: copyObject(quarantine/key -> destBucket/key)
            API->>DB: Conditional update PENDING_UPLOAD -> READY
            API->>S3: Best-effort deleteObject(quarantine, key)
            API-->>C: 200 FileResponse (READY)
        end
    end
```

- `headObject` returning `404` / `NoSuchKey` throws `409 CONFLICT` (`UPLOAD_INCOMPLETE`) so the client can finish uploading or retry `complete`.
- `initUpload` normalizes `contentType` by stripping parameters (e.g. `audio/webm;codecs=opus` → `audio/webm`) before validating against `FILE_PURPOSE_RULES` and signing `Content-Type`.
- `FileSignatureDetector` inspects the first 8 KB via `file-type`. Note: Chrome/Chromium `MediaRecorder` audio-only WebM files are detected as `video/webm` by `file-type`, so `audio/webm` must accept `video/webm` container signatures.
- `copyObject` uses `CopySource: \`${quarantineBucket}/${encodeURIComponent(key)}\``.
- If `deleteObject` on `quarantine` fails after `copyObject` + DB commit, log a warning and return `200 READY` (the 1-day lifecycle rule on `quarantine` cleans it up).

### 1.4. `public.ts` boundary, `claim`, and `getDownloadUrl`

- `claimFiles(ownerId: string, purpose: FilePurpose, fileIds: string[]): Promise<ClaimedFileDto[]>`:
  - Deduplicate `fileIds`.
  - Fetch matching files; verify every requested id exists, belongs to `ownerId`, matches `purpose`, and has `status === 'READY'`.
  - Execute atomic conditional update for unclaimed ids (`status: 'READY'`, `claimedAt: null` → `$set: { claimedAt: now }`); ids already claimed by the same `ownerId` and `purpose` succeed idempotently without changing `claimedAt`.
- `getDownloadUrl(fileId: string, options?: { ownerId?: string }): Promise<string>`:
  - Requires `status === 'READY'`.
  - If `visibility === 'PUBLIC'`: return `${STORAGE_PUBLIC_BASE_URL}/${storageKey}`.
  - If `visibility === 'PRIVATE'`: if `options?.ownerId` is provided and does not match `file.ownerId`, throw `404 NOT_FOUND`; otherwise return `presignGet(privateBucket, storageKey, STORAGE_PRESIGN_GET_TTL_SEC)` using the `purpose`'s `downloadDisposition` (`inline` + `file.mimeType` for playable audio like `SPEAKING_AUDIO`, or `attachment` + `application/octet-stream` for downloadable documents like PDFs).
- `getAudioForOwner(fileId: string, ownerId: string)`: convenience wrapper verifying `ownerId` and `purpose === 'SPEAKING_AUDIO'` (or `audio/*`), returning `{ fileId, url, mimeType, sizeBytes }` (presigned `GET` URL).
- `storeBuffer(buffer: Buffer, input: { purpose, originalName, mimeType, ownerId? })`: uploads directly to `private` or `public` bucket (according to `purpose.visibility`) and persists a `READY` `File` document (for internal server-side producers such as `tts`).
- `markDeleted(fileIds: string[])`: sets `status: 'DELETED'` so `FileCleanupJob` deletes objects asynchronously.

### 1.5. Cleanup Queue (`file-queue`)

- Add `QUEUE_NAME.FILE = 'file-queue'` to `src/core/queue/queue.constants.ts` and `FILE_JOB_NAME.CLEANUP = 'file:cleanup'` to `file.constants.ts`.
- `FileCleanupProducer.schedule()` registers a repeatable job via `upsertJobScheduler` (every `15` minutes) so only **one** worker runs cleanup in multi-instance deployments.
- `FileCleanupConsumer` processes batches:
  1. **Expired pending / unclaimed:** `PENDING_UPLOAD` older than `1h` or `READY` with `claimedAt: null` older than `24h` → transition to `EXPIRED` in MongoDB **first**, then `deleteObject` from `quarantine` / `private` / `public`, only for the files the update really expired (`expireUnclaimed` returns their ids): a file claimed after the candidates were read keeps its object.
  2. **Deleted files:** `status: 'DELETED'` → delete object from `private`/`public` and remove or mark purged in DB.

### 1.6. Temporary Compatibility for Untouched Callers

- Keep `@deprecated` `FileService.findById` and type aliases (`AudioFileType`, `ImageFileType`) in `file.service.ts` / `file.model.ts` so `attempt.service.ts`, `voice.service.ts`, `generated-audio.service.ts`, and `forecast.mapper.ts` compile without changing their business logic in this ticket.
- Avatars are the one caller moved to the new flow here, because removing `File.url` would otherwise blank every avatar: `account`, `voice-room` and `attempt` populate `avatarId` with `PUBLIC_FILE_URL_SELECT` and build the URL with `buildPublicFileUrl`. The response field `avatarUrl` is unchanged.

### 1.7. Public URLs and caching

- `File` stores `storageKey`, never a URL. A public URL is `${STORAGE_PUBLIC_BASE_URL}/${storageKey}`, so changing the CDN domain is an env change, not a data migration. A private URL is a presigned `GET` made on each read.
- Objects in `public` carry `Cache-Control: public, max-age=31536000, immutable`, set by the server on `copyObject` (`MetadataDirective: 'REPLACE'`) and `putObject`.
- In production `STORAGE_PUBLIC_BASE_URL` is a custom domain on the `public` bucket. `r2.dev` is rate-limited and is not cached by the Cloudflare CDN.

---

## 2. Constants & Error Codes

- **`file.constants.ts`**:
  - `FILE_STATUS`: `{ PENDING_UPLOAD: 'PENDING_UPLOAD', READY: 'READY', REJECTED: 'REJECTED', EXPIRED: 'EXPIRED', DELETED: 'DELETED' } as const`
  - `FILE_VISIBILITY`: `{ PUBLIC: 'PUBLIC', PRIVATE: 'PRIVATE' } as const`
  - `FILE_PURPOSE`: `{ SPEAKING_AUDIO: 'SPEAKING_AUDIO', AVATAR: 'AVATAR', FORECAST_THUMBNAIL: 'FORECAST_THUMBNAIL', TTS_AUDIO: 'TTS_AUDIO', CHAT_ATTACHMENT: 'CHAT_ATTACHMENT' } as const`
  - `FILE_PURPOSE_RULES`: per-purpose `{ visibility, downloadDisposition, maxSizeBytes, allowedTypes: [{ mime, extensions }] }`:
    - `SPEAKING_AUDIO`: `PRIVATE`, `inline`, 15 MB, `audio/webm`, `audio/mpeg`, `audio/mp4`, `audio/ogg`, `audio/wav`
    - `AVATAR`, `FORECAST_THUMBNAIL`: `PUBLIC`, `inline`, 5 MB, `image/jpeg`, `image/png`, `image/webp`
    - `TTS_AUDIO`: `PUBLIC`, `inline`, 10 MB, `audio/mpeg`
    - `CHAT_ATTACHMENT`: `PRIVATE`, `attachment` (or `inline` for `image/*`/`audio/*`), 15 MB, `image/jpeg`, `image/png`, `image/webp`, `audio/webm`, `audio/mpeg`, `audio/mp4`, `audio/ogg`, `application/pdf`
  - `CLIENT_UPLOAD_PURPOSES`: `[AVATAR, SPEAKING_AUDIO, CHAT_ATTACHMENT, FORECAST_THUMBNAIL]`
  - `FILE_LIMITS`: `{ MAX_UNCLAIMED_PER_USER: 20, MAGIC_BYTES_READ_SIZE: 8192, PENDING_TTL_MS: 3_600_000, UNCLAIMED_TTL_MS: 86_400_000, CLEANUP_BATCH_SIZE: 100 }`
  - `FILE_RESILIENCE`: `{ TIMEOUT_MS: 10_000, FAILURE_THRESHOLD: 5, HALF_OPEN_AFTER_MS: 30_000 }`
- **Error codes:** Reuse `ERROR_CODES.NOT_FOUND` (`RES_001` for missing/foreign files), `ERROR_CODES.VALIDATION_ERROR` (`REQ_001` for invalid purpose/type/size/quota), and `ERROR_CODES.CONFLICT` (`RES_003` for incomplete upload or invalid state transition).

---

## 3. Endpoints & Contracts

All routes mounted at `/api/v1/file` and protected by `authMiddleware`:

| Method & Path | Request | Response |
| :--- | :--- | :--- |
| `POST /api/v1/file/uploads` | `{ fileName: string, contentType: string, sizeBytes: number, purpose: 'AVATAR' \| 'SPEAKING_AUDIO' \| 'CHAT_ATTACHMENT' }` | `201`: `{ fileId, upload: { method: 'PUT', url, headers, expiresAt } }` |
| `POST /api/v1/file/:id/complete` | Path param `id` (ObjectId) | `200`: `FileResponse` (`{ fileId, status, purpose, visibility, mimeType, sizeBytes, url?, rejectReason? }`) |
| `GET /api/v1/file/:id` | Path param `id` (ObjectId) | `200`: `FileResponse` (owner-only; `url` is presigned `GET` for `PRIVATE` `READY` or public CDN URL for `PUBLIC` `READY`) |

---

## 4. Testing Strategy

- **`InMemoryStorageProvider`** registered in `file.di.ts` when `NODE_ENV === 'test'` (unless overridden).
- **Unit & Integration Tests:**
  - `initUpload`: validates purpose, MIME/extension mismatch, `sizeBytes > maxSizeBytes`, and `MAX_PENDING_PER_USER` quota.
  - `completeUpload`: verifies `409` when object missing, `REJECTED` on oversized `headObject` or spoofed magic bytes (`file-type`), `READY` + `copyObject` on valid audio/image, and idempotency when called twice.
  - `claimFiles`: verifies ownership, `READY` status, `purpose` match, atomic concurrency safety, and idempotency.
  - `getDownloadUrl` / `getAudioForOwner`: verifies `404` on foreign/unready files and presigned vs public URL generation.
  - `FileCleanupConsumer`: verifies `PENDING_UPLOAD` and unclaimed `READY` expiration commits DB status before deleting storage objects.
