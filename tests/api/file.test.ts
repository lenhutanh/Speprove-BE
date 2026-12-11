import { Types } from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { createApp } from '~/main/app'
import { InMemoryStorageProvider } from '~/modules/file/adapters/storage/in-memory-storage.provider'
import {
  FILE_HTTP_HEADERS,
  FILE_LIMITS,
  FILE_PURPOSE,
  FILE_PURPOSE_RULES,
  FILE_REJECT_REASON,
  FILE_STATUS,
  FILE_TOKENS,
  FILE_VISIBILITY
} from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { IFileRepository } from '~/modules/file/file.repository.interface'
import { InitUploadInput } from '~/modules/file/file.validation'
import { FileCleanupConsumer } from '~/modules/file/jobs/file-cleanup.consumer'
import { FileService } from '~/modules/file/public'
import { EdgeTTSProvider } from '~/modules/tts/adapters/edge-tts.provider'
import { resetMongo, startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'
import { accessTokenForUser } from '../helpers/tokens'

const OWNER = '507f1f77bcf86cd799439011'
const STRANGER = '507f1f77bcf86cd799439022'
const BASE = '/api/v1/file'

const PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00,
  0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89
])
const MP3_BYTES = Buffer.from([
  0x49, 0x44, 0x33, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xfb, 0x90, 0x00, 0x00, 0x00, 0x00, 0x00
])
const TEXT_BYTES = Buffer.from('console.log("not an image")')

interface Sample {
  purpose: InitUploadInput['purpose']
  fileName: string
  extension: string
  contentType: string
  bytes: Buffer
}

const AVATAR: Sample = {
  purpose: FILE_PURPOSE.AVATAR,
  fileName: 'avatar.png',
  extension: 'png',
  contentType: 'image/png',
  bytes: PNG_BYTES
}
const ANSWER: Sample = {
  purpose: FILE_PURPOSE.SPEAKING_AUDIO,
  fileName: 'answer.mp3',
  extension: 'mp3',
  contentType: 'audio/mpeg',
  bytes: MP3_BYTES
}

describe('file module', () => {
  let app: ReturnType<typeof createApp>
  let fileService: FileService
  let storage: InMemoryStorageProvider
  let cleanup: FileCleanupConsumer

  const as = (userId: string) => ({ Authorization: `Bearer ${accessTokenForUser(userId)}` })

  const startUpload = async (ownerId: string, sample: Sample): Promise<string> => {
    const { fileId } = await fileService.initUpload(ownerId, {
      fileName: sample.fileName,
      contentType: sample.contentType,
      sizeBytes: sample.bytes.length,
      purpose: sample.purpose
    })
    return fileId
  }

  const putInQuarantine = (fileId: string, sample: Sample, bytes = sample.bytes): void => {
    storage.seedObject(env.STORAGE.BUCKETS.QUARANTINE, `${fileId}.${sample.extension}`, bytes, sample.contentType)
  }

  const uploadReady = async (ownerId: string, sample: Sample): Promise<string> => {
    const fileId = await startUpload(ownerId, sample)
    putInQuarantine(fileId, sample)
    await fileService.completeUpload(ownerId, fileId)
    return fileId
  }

  const makeOlderThan = async (fileId: string, ageMs: number): Promise<void> => {
    await File.collection.updateOne(
      { _id: new Types.ObjectId(fileId) },
      { $set: { createdAt: new Date(Date.now() - ageMs - 60_000) } }
    )
  }

  const statusOf = async (fileId: string) => (await File.findById(fileId).lean())?.status

  beforeAll(async () => {
    setupTestContainer()
    storage = container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)
    fileService = container.resolve(FileService)
    cleanup = container.resolve(FileCleanupConsumer)
    app = createApp()
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(async () => {
    await resetMongo()
    storage.clear()
  })

  afterEach(() => vi.restoreAllMocks())

  describe('POST /file/uploads', () => {
    const send = (body: Record<string, unknown>, userId = OWNER) =>
      request(app).post(`${BASE}/uploads`).set(as(userId)).send(body)

    it('[AC2] creates a pending file and answers a presigned PUT to the quarantine bucket', async () => {
      const res = await send({
        fileName: 'answer.mp3',
        contentType: 'audio/mpeg',
        sizeBytes: 1024,
        purpose: 'SPEAKING_AUDIO'
      })

      expect(res.status).toBe(201)
      expect(res.headers['cache-control']).toBe(FILE_HTTP_HEADERS.CACHE_CONTROL_NO_STORE)
      expect(Object.keys(res.body.data).sort()).toEqual(['fileId', 'upload'])

      const { fileId, upload } = res.body.data
      expect(upload).toEqual({
        method: 'PUT',
        url: expect.stringContaining(`${env.STORAGE.BUCKETS.QUARANTINE}/${fileId}.mp3`),
        headers: { 'Content-Type': 'audio/mpeg' },
        expiresAt: expect.any(String)
      })

      const doc = await File.findById(fileId).lean()
      expect(doc).toMatchObject({
        status: FILE_STATUS.PENDING_UPLOAD,
        purpose: FILE_PURPOSE.SPEAKING_AUDIO,
        visibility: FILE_VISIBILITY.PRIVATE,
        storageKey: `${fileId}.mp3`,
        sizeBytes: 1024,
        claimedAt: null
      })
      expect(String(doc?.ownerId)).toBe(OWNER)
    })

    it('[AC2] drops content type parameters such as the codec', async () => {
      const res = await send({
        fileName: 'recording.webm',
        contentType: 'audio/webm;codecs=opus',
        sizeBytes: 2048,
        purpose: 'SPEAKING_AUDIO'
      })

      expect(res.status).toBe(201)
      expect(res.body.data.upload.headers['Content-Type']).toBe('audio/webm')
    })

    it('[AC2] refuses purposes that only the server creates', async () => {
      for (const purpose of [FILE_PURPOSE.TTS_AUDIO, FILE_PURPOSE.TOPIC_IMAGE]) {
        const res = await send({ fileName: 'file.png', contentType: 'image/png', sizeBytes: 512, purpose })
        expect(res.status).toBe(422)
      }
    })

    it('[AC2] refuses a type, an extension or a size the purpose does not allow', async () => {
      const wrongType = await send({
        fileName: 'cv.pdf',
        contentType: 'application/pdf',
        sizeBytes: 512,
        purpose: 'AVATAR'
      })
      const wrongExtension = await send({
        fileName: 'avatar.exe',
        contentType: 'image/png',
        sizeBytes: 512,
        purpose: 'AVATAR'
      })
      const tooLarge = await send({
        fileName: 'avatar.png',
        contentType: 'image/png',
        sizeBytes: FILE_PURPOSE_RULES.AVATAR.maxSizeBytes + 1,
        purpose: 'AVATAR'
      })

      expect(wrongType.status).toBe(422)
      expect(wrongExtension.status).toBe(422)
      expect(tooLarge.status).toBe(422)
    })

    it('requires a signed-in user', async () => {
      const res = await request(app)
        .post(`${BASE}/uploads`)
        .send({ fileName: 'avatar.png', contentType: 'image/png', sizeBytes: 512, purpose: 'AVATAR' })

      expect(res.status).toBe(401)
    })

    it('[AC2] counts pending and unclaimed files towards the quota, but not claimed ones', async () => {
      const readyId = await uploadReady(OWNER, AVATAR)
      for (let i = 1; i < FILE_LIMITS.MAX_UNCLAIMED_PER_USER; i++) {
        await startUpload(OWNER, ANSWER)
      }
      const body = { fileName: 'avatar.png', contentType: 'image/png', sizeBytes: PNG_BYTES.length, purpose: 'AVATAR' }

      expect((await send(body)).status).toBe(429)
      expect((await send(body, STRANGER)).status).toBe(201)

      await fileService.claimFiles(OWNER, FILE_PURPOSE.AVATAR, [readyId])
      expect((await send(body)).status).toBe(201)
    })
  })

  describe('POST /file/:id/complete', () => {
    const complete = (fileId: string, userId = OWNER) => request(app).post(`${BASE}/${fileId}/complete`).set(as(userId))

    it('[AC2] moves a private file to the private bucket and answers a short-lived inline URL', async () => {
      const fileId = await startUpload(OWNER, ANSWER)
      putInQuarantine(fileId, ANSWER)
      const key = `${fileId}.mp3`

      const res = await complete(fileId)

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ fileId, status: FILE_STATUS.READY, sizeBytes: MP3_BYTES.length })
      expect(res.body.data.url).toContain(`${env.STORAGE.BUCKETS.PRIVATE}/${key}`)
      expect(res.body.data.url).toContain('disposition=inline')
      expect(storage.hasObject(env.STORAGE.BUCKETS.QUARANTINE, key)).toBe(false)
      expect(storage.getObject(env.STORAGE.BUCKETS.PRIVATE, key)).toMatchObject({ contentType: 'audio/mpeg' })
      expect(storage.getObject(env.STORAGE.BUCKETS.PRIVATE, key)?.cacheControl).toBeUndefined()
    })

    it('[AC2] moves a public file to the public bucket with a permanent cache header', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR)
      const key = `${fileId}.png`

      const res = await complete(fileId)

      expect(res.status).toBe(200)
      expect(res.body.data.url).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${key}`)
      expect(storage.getObject(env.STORAGE.BUCKETS.PUBLIC, key)).toMatchObject({
        contentType: 'image/png',
        cacheControl: FILE_HTTP_HEADERS.CACHE_CONTROL_IMMUTABLE
      })
    })

    it('[AC2] answers the same result when called again', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR)

      const first = await complete(fileId)
      const second = await complete(fileId)

      expect(second.status).toBe(200)
      expect(second.body.data).toEqual(first.body.data)
    })

    it('[AC2] rejects content that is not the declared type and removes it from quarantine', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR, TEXT_BYTES)

      const res = await complete(fileId)

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({
        status: FILE_STATUS.REJECTED,
        rejectReason: FILE_REJECT_REASON.INVALID_FILE_TYPE
      })
      expect(res.body.data.url).toBeUndefined()
      expect(storage.hasObject(env.STORAGE.BUCKETS.QUARANTINE, `${fileId}.png`)).toBe(false)
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${fileId}.png`)).toBe(false)
    })

    it('[AC2] rejects an object larger than the purpose allows', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      const oversized = Buffer.concat([PNG_BYTES, Buffer.alloc(FILE_PURPOSE_RULES.AVATAR.maxSizeBytes)])
      putInQuarantine(fileId, AVATAR, oversized)

      const res = await complete(fileId)

      expect(res.body.data).toMatchObject({
        status: FILE_STATUS.REJECTED,
        rejectReason: FILE_REJECT_REASON.SIZE_MISMATCH
      })
    })

    it('[AC2] answers 409 when nothing was uploaded yet', async () => {
      const fileId = await startUpload(OWNER, AVATAR)

      const res = await complete(fileId)

      expect(res.status).toBe(409)
      expect(await statusOf(fileId)).toBe(FILE_STATUS.PENDING_UPLOAD)
    })

    it('[AC2] answers 409 when the upload has expired', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      await File.updateOne({ _id: fileId }, { $set: { status: FILE_STATUS.EXPIRED } })

      expect((await complete(fileId)).status).toBe(409)
    })

    it('[AC4] answers 404 for a file of another user', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR)

      expect((await complete(fileId, STRANGER)).status).toBe(404)
      expect(await statusOf(fileId)).toBe(FILE_STATUS.PENDING_UPLOAD)
    })

    it('[AC5] answers the stored file when another request finished the upload first', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR)
      const fileRepository = container.resolve<IFileRepository>(TOKENS.IFileRepository)
      const transition = fileRepository.transitionFromPending.bind(fileRepository)
      vi.spyOn(fileRepository, 'transitionFromPending').mockImplementation(async (...args) => {
        await transition(...args)
        return null
      })

      const res = await complete(fileId)

      expect(res.status).toBe(200)
      expect(res.body.data).toMatchObject({ fileId, status: FILE_STATUS.READY })
    })

    it('[AC2] still answers READY when the quarantine copy cannot be deleted', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR)
      vi.spyOn(storage, 'deleteObject').mockRejectedValue(new Error('storage down'))

      const res = await complete(fileId)

      expect(res.body.data.status).toBe(FILE_STATUS.READY)
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${fileId}.png`)).toBe(true)
    })
  })

  describe('GET /file/:id', () => {
    it('answers the status, with a URL only once the file is ready', async () => {
      const pendingId = await startUpload(OWNER, AVATAR)
      const readyId = await uploadReady(OWNER, AVATAR)

      const pending = await request(app).get(`${BASE}/${pendingId}`).set(as(OWNER))
      const ready = await request(app).get(`${BASE}/${readyId}`).set(as(OWNER))

      expect(pending.status).toBe(200)
      expect(pending.headers['cache-control']).toBe(FILE_HTTP_HEADERS.CACHE_CONTROL_NO_STORE)
      expect(pending.body.data.status).toBe(FILE_STATUS.PENDING_UPLOAD)
      expect(pending.body.data.url).toBeUndefined()
      expect(ready.body.data.url).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${readyId}.png`)
    })

    it('[AC4] answers 404 for a file of another user', async () => {
      const fileId = await uploadReady(OWNER, ANSWER)

      expect((await request(app).get(`${BASE}/${fileId}`).set(as(STRANGER))).status).toBe(404)
    })
  })

  describe('claimFiles', () => {
    it('[AC4] claims ready files and keeps the first claim time when claimed again', async () => {
      const fileId = await uploadReady(OWNER, ANSWER)

      const claimed = await fileService.claimFiles(OWNER, FILE_PURPOSE.SPEAKING_AUDIO, [fileId, fileId])
      const firstClaimedAt = (await File.findById(fileId).lean())?.claimedAt
      await fileService.claimFiles(OWNER, FILE_PURPOSE.SPEAKING_AUDIO, [fileId])

      expect(claimed).toEqual([expect.objectContaining({ fileId, purpose: FILE_PURPOSE.SPEAKING_AUDIO })])
      expect(firstClaimedAt).toBeInstanceOf(Date)
      expect((await File.findById(fileId).lean())?.claimedAt).toEqual(firstClaimedAt)
    })

    it('[AC4] refuses a file of another user, a file that is not ready and a different purpose', async () => {
      const readyId = await uploadReady(OWNER, ANSWER)
      const pendingId = await startUpload(OWNER, ANSWER)

      await expect(fileService.claimFiles(STRANGER, FILE_PURPOSE.SPEAKING_AUDIO, [readyId])).rejects.toMatchObject({
        code: ERROR_CODES.NOT_FOUND.code
      })
      await expect(fileService.claimFiles(OWNER, FILE_PURPOSE.SPEAKING_AUDIO, [pendingId])).rejects.toMatchObject({
        code: ERROR_CODES.CONFLICT.code
      })
      await expect(fileService.claimFiles(OWNER, FILE_PURPOSE.AVATAR, [readyId])).rejects.toMatchObject({
        code: ERROR_CODES.VALIDATION_ERROR.code
      })
      expect((await File.findById(readyId).lean())?.claimedAt).toBeNull()
    })
  })

  describe('download URLs', () => {
    it('[AC4] gives the owner a private audio URL and hides it from anyone else', async () => {
      const fileId = await uploadReady(OWNER, ANSWER)

      const audio = await fileService.getAudioForOwner(fileId, OWNER)

      expect(audio).toEqual({
        fileId,
        url: expect.stringContaining(`${env.STORAGE.BUCKETS.PRIVATE}/${fileId}.mp3`),
        mimeType: 'audio/mpeg',
        sizeBytes: MP3_BYTES.length
      })
      await expect(fileService.getAudioForOwner(fileId, STRANGER)).rejects.toMatchObject({
        code: ERROR_CODES.NOT_FOUND.code
      })
      await expect(fileService.getDownloadUrl(fileId, { ownerId: STRANGER })).rejects.toMatchObject({
        code: ERROR_CODES.NOT_FOUND.code
      })
    })

    it('gives anyone the public URL of a public file', async () => {
      const fileId = await uploadReady(OWNER, AVATAR)

      expect(await fileService.getDownloadUrl(fileId, { ownerId: STRANGER })).toBe(
        `${env.STORAGE.PUBLIC_BASE_URL}/${fileId}.png`
      )
    })

    it('[AC4] gives no URL for a file that is not ready', async () => {
      const fileId = await startUpload(OWNER, ANSWER)

      await expect(fileService.getDownloadUrl(fileId)).rejects.toMatchObject({ code: ERROR_CODES.NOT_FOUND.code })
      await expect(fileService.getAudioForOwner(fileId, OWNER)).rejects.toMatchObject({
        code: ERROR_CODES.NOT_FOUND.code
      })
    })
  })

  describe('storeBuffer', () => {
    it('stores a server-made file as ready and claimed in the bucket of its purpose', async () => {
      const stored = await fileService.storeBuffer(MP3_BYTES, {
        purpose: FILE_PURPOSE.TTS_AUDIO,
        originalName: 'question.mp3',
        mimeType: 'audio/mpeg'
      })

      expect(stored).toMatchObject({ status: FILE_STATUS.READY, ownerId: null })
      expect(stored.claimedAt).toBeInstanceOf(Date)
      expect(stored.url).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${stored.storageKey}`)
      expect(storage.getObject(env.STORAGE.BUCKETS.PUBLIC, stored.storageKey)).toMatchObject({
        contentType: 'audio/mpeg',
        cacheControl: FILE_HTTP_HEADERS.CACHE_CONTROL_IMMUTABLE
      })
    })

    it('stores a private server-made file without a cache header, under the bin extension when the name has none', async () => {
      const stored = await fileService.storeBuffer(MP3_BYTES, {
        purpose: FILE_PURPOSE.SPEAKING_AUDIO,
        originalName: 'recording',
        mimeType: 'audio/mpeg',
        ownerId: OWNER
      })

      expect(stored.storageKey).toBe(`${stored.id}.bin`)
      expect(stored.url).toContain(`${env.STORAGE.BUCKETS.PRIVATE}/${stored.storageKey}`)
      expect(storage.getObject(env.STORAGE.BUCKETS.PRIVATE, stored.storageKey)?.cacheControl).toBeUndefined()
    })
  })

  describe('deprecated callers', () => {
    it('findById answers a ready file with its URL and a pending one without', async () => {
      const readyId = await uploadReady(OWNER, AVATAR)
      const pendingId = await startUpload(OWNER, AVATAR)

      expect((await fileService.findById(readyId)).url).toBe(`${env.STORAGE.PUBLIC_BASE_URL}/${readyId}.png`)
      expect((await fileService.findById(pendingId)).url).toBe('')
      await expect(fileService.findById(new Types.ObjectId().toString())).rejects.toMatchObject({
        code: ERROR_CODES.NOT_FOUND.code
      })
    })

    it('generateAndSaveAudio stores the generated speech as public TTS audio', async () => {
      vi.spyOn(container.resolve(EdgeTTSProvider), 'textToSpeech').mockResolvedValue({ buffer: MP3_BYTES, duration: 1 })

      const stored = await fileService.generateAndSaveAudio({
        text: 'Describe your hometown',
        voiceCode: 'en-US-AriaNeural',
        speed: 1,
        pitch: 0,
        folder: 'unused'
      })

      expect(stored).toMatchObject({ purpose: FILE_PURPOSE.TTS_AUDIO, status: FILE_STATUS.READY })
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, stored.storageKey)).toBe(true)
    })
  })

  describe('FileCleanupConsumer', () => {
    it('[AC5] expires stale pending uploads and removes them from quarantine', async () => {
      const fileId = await startUpload(OWNER, AVATAR)
      putInQuarantine(fileId, AVATAR)
      await makeOlderThan(fileId, FILE_LIMITS.PENDING_TTL_MS)

      const result = await cleanup.runCleanup()

      expect(result).toEqual({ expired: 1, purged: 0 })
      expect(await statusOf(fileId)).toBe(FILE_STATUS.EXPIRED)
      expect(storage.hasObject(env.STORAGE.BUCKETS.QUARANTINE, `${fileId}.png`)).toBe(false)
    })

    it('[AC5] expires ready files never claimed and removes their object', async () => {
      const fileId = await uploadReady(OWNER, AVATAR)
      await makeOlderThan(fileId, FILE_LIMITS.UNCLAIMED_TTL_MS)

      const result = await cleanup.runCleanup()

      expect(result).toEqual({ expired: 1, purged: 0 })
      expect(await statusOf(fileId)).toBe(FILE_STATUS.EXPIRED)
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${fileId}.png`)).toBe(false)
    })

    it('[AC5] leaves recent and claimed files alone', async () => {
      const recentId = await uploadReady(OWNER, AVATAR)
      const claimedId = await uploadReady(OWNER, AVATAR)
      await fileService.claimFiles(OWNER, FILE_PURPOSE.AVATAR, [claimedId])
      await makeOlderThan(claimedId, FILE_LIMITS.UNCLAIMED_TTL_MS)

      const result = await cleanup.runCleanup()

      expect(result).toEqual({ expired: 0, purged: 0 })
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${recentId}.png`)).toBe(true)
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${claimedId}.png`)).toBe(true)
    })

    it('[AC5] purges deleted files from storage and from the database', async () => {
      const fileId = await uploadReady(OWNER, AVATAR)
      await fileService.claimFiles(OWNER, FILE_PURPOSE.AVATAR, [fileId])
      await fileService.markDeleted([fileId])

      const result = await cleanup.runCleanup()

      expect(result).toEqual({ expired: 0, purged: 1 })
      expect(await File.findById(fileId)).toBeNull()
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${fileId}.png`)).toBe(false)
    })

    it('[AC5] keeps a deleted file in the database when its object cannot be removed, so the next run retries', async () => {
      const fileId = await uploadReady(OWNER, AVATAR)
      await fileService.claimFiles(OWNER, FILE_PURPOSE.AVATAR, [fileId])
      await fileService.markDeleted([fileId])
      vi.spyOn(storage, 'deleteObject').mockRejectedValue(new Error('storage down'))

      const result = await cleanup.runCleanup()

      expect(result).toEqual({ expired: 0, purged: 0 })
      expect(await statusOf(fileId)).toBe(FILE_STATUS.DELETED)
    })

    it('[AC5] keeps the object of a file claimed while the cleanup is running', async () => {
      const fileId = await uploadReady(OWNER, AVATAR)
      await makeOlderThan(fileId, FILE_LIMITS.UNCLAIMED_TTL_MS)

      const fileRepository = container.resolve<IFileRepository>(TOKENS.IFileRepository)
      const findCandidates = fileRepository.findCleanupCandidates.bind(fileRepository)
      vi.spyOn(fileRepository, 'findCleanupCandidates').mockImplementation(async (...args) => {
        const candidates = await findCandidates(...args)
        await fileService.claimFiles(OWNER, FILE_PURPOSE.AVATAR, [fileId])
        return candidates
      })

      const result = await cleanup.runCleanup()

      expect(result.expired).toBe(0)
      expect(await statusOf(fileId)).toBe(FILE_STATUS.READY)
      expect(storage.hasObject(env.STORAGE.BUCKETS.PUBLIC, `${fileId}.png`)).toBe(true)
    })
  })
})
