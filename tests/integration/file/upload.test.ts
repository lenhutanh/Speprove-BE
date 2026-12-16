import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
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
import { FileService } from '~/modules/file/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import {
  OWNER,
  STRANGER,
  BASE,
  PNG_BYTES,
  MP3_BYTES,
  TEXT_BYTES,
  AVATAR,
  ANSWER,
  as,
  startUpload,
  putInQuarantine,
  uploadReady,
  statusOf
} from './file.fixtures'

describe('file uploads', () => {
  let app: ReturnType<typeof createApp>
  let fileService: FileService
  let storage: InMemoryStorageProvider

  beforeAll(async () => {
    setupTestContainer()
    storage = container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)
    app = createApp()
    fileService = container.resolve(FileService)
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

    it('[AC2] refuses a purpose that only the server creates', async () => {
      const res = await send({
        fileName: 'file.mp3',
        contentType: 'audio/mpeg',
        sizeBytes: 512,
        purpose: FILE_PURPOSE.TTS_AUDIO
      })
      expect(res.status).toBe(422)
    })

    it('[AC2] accepts a forecast thumbnail image', async () => {
      const res = await send({
        fileName: 'cover.png',
        contentType: 'image/png',
        sizeBytes: 512,
        purpose: FILE_PURPOSE.FORECAST_THUMBNAIL
      })
      expect(res.status).toBe(201)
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
})
