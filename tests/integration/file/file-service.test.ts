import { Types } from 'mongoose'
import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { InMemoryStorageProvider } from '~/modules/file/adapters/storage/in-memory-storage.provider'
import { FILE_HTTP_HEADERS, FILE_PURPOSE, FILE_STATUS, FILE_TOKENS } from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { FileService } from '~/modules/file/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { OWNER, STRANGER, MP3_BYTES, AVATAR, ANSWER, startUpload, uploadReady } from './file.fixtures'

describe('file service', () => {
  let fileService: FileService
  let storage: InMemoryStorageProvider

  beforeAll(async () => {
    setupTestContainer()
    storage = container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)
    fileService = container.resolve(FileService)
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(async () => {
    await resetMongo()
    storage.clear()
  })

  afterEach(() => vi.restoreAllMocks())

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

    it('[AC4] refuses non-speaking-audio files in getAudioForOwner', async () => {
      const avatarId = await uploadReady(OWNER, AVATAR)

      await expect(fileService.getAudioForOwner(avatarId, OWNER)).rejects.toMatchObject({
        code: ERROR_CODES.VALIDATION_ERROR.code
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

  describe('getPublicUrls', () => {
    it('returns the URLs of ready public files in one query and leaves out private, pending and unknown ones', async () => {
      const avatarId = await uploadReady(OWNER, AVATAR)
      const answerId = await uploadReady(OWNER, ANSWER)
      const pendingId = await startUpload(OWNER, AVATAR)
      const unknownId = new Types.ObjectId().toString()

      const urls = await fileService.getPublicUrls([avatarId, answerId, pendingId, unknownId, avatarId])

      expect([...urls.entries()]).toEqual([[avatarId, `${env.STORAGE.PUBLIC_BASE_URL}/${avatarId}.png`]])
      expect(await fileService.getPublicUrls([])).toEqual(new Map())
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
  })
})
