import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { env } from '~/config/env.config'
import { TOKENS } from '~/core/di/di.constants'
import { InMemoryStorageProvider } from '~/modules/file/adapters/storage/in-memory-storage.provider'
import { FILE_LIMITS, FILE_PURPOSE, FILE_STATUS, FILE_TOKENS } from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { IFileRepository } from '~/modules/file/file.repository.interface'
import { FileCleanupConsumer } from '~/modules/file/jobs/file-cleanup.consumer'
import { FileService } from '~/modules/file/public'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { OWNER, AVATAR, startUpload, putInQuarantine, uploadReady, makeOlderThan, statusOf } from './file.fixtures'

describe('file cleanup', () => {
  let fileService: FileService
  let storage: InMemoryStorageProvider
  let cleanup: FileCleanupConsumer

  beforeAll(async () => {
    setupTestContainer()
    storage = container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)
    fileService = container.resolve(FileService)
    cleanup = container.resolve(FileCleanupConsumer)
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(async () => {
    await resetMongo()
    storage.clear()
  })

  afterEach(() => vi.restoreAllMocks())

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
