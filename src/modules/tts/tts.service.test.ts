import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileService } from '~/modules/file/public'
import { FakeTTSProvider } from './adapters/fake-tts.provider'
import type { IGeneratedAudioRepository } from './generated-audio.repository.interface'
import { TTSService } from './tts.service'
import { buildTTSCacheKey } from './tts.util'

type Row = { id: string; cacheKey: string; fileId: string; text: string; voiceCode: string }

const ARIA = { voiceCode: 'en-US-AriaNeural', speed: 1, pitch: 0 }

const setup = () => {
  const rows: Row[] = []
  const files = new Map<string, string>()
  let nextFile = 0

  const repository = {
    findByCacheKeys: vi.fn(async (keys: string[]) => rows.filter((row) => keys.includes(row.cacheKey))),
    findByCacheKey: vi.fn(async (key: string) => rows.find((row) => row.cacheKey === key) ?? null),
    create: vi.fn(async (data: Omit<Row, 'id'>) => {
      if (rows.some((row) => row.cacheKey === data.cacheKey)) throw Object.assign(new Error('E11000'), { code: 11000 })
      const row = { id: `row-${rows.length}`, ...data }
      rows.push(row)
      return row
    }),
    updateOne: vi.fn(async (filter: { cacheKey: string }, update: { $set: { fileId: string } }) => {
      const row = rows.find((item) => item.cacheKey === filter.cacheKey)
      if (row) row.fileId = update.$set.fileId
      return row ?? null
    })
  }

  const fileService = {
    storeBuffer: vi.fn(async () => {
      const id = `file-${nextFile++}`
      files.set(id, `https://cdn/${id}.mp3`)
      return { id, url: files.get(id)! }
    }),
    getPublicUrls: vi.fn(
      async (ids: string[]) => new Map(ids.filter((id) => files.has(id)).map((id) => [id, files.get(id)!]))
    ),
    markDeleted: vi.fn(async (ids: string[]) => {
      ids.forEach((id) => files.delete(id))
      return ids.length
    })
  }

  const provider = new FakeTTSProvider()
  const service = new TTSService(
    provider,
    repository as unknown as IGeneratedAudioRepository,
    fileService as unknown as FileService
  )

  return { service, provider, repository, fileService, rows, files }
}

describe('TTSService', () => {
  let ctx: ReturnType<typeof setup>

  beforeEach(() => {
    ctx = setup()
  })

  describe('findAudios', () => {
    it('returns cached audio and null for the rest without calling the engine', async () => {
      const cached = await ctx.service.getOrCreateAudio({ text: 'Cached', ...ARIA })
      ctx.provider.synthesizeCalls = 0

      const found = await ctx.service.findAudios([
        { text: 'Missing', ...ARIA },
        { text: 'Cached', ...ARIA }
      ])

      expect(found).toEqual([null, cached])
      expect(ctx.provider.synthesizeCalls).toBe(0)
    })
  })

  describe('getOrCreateAudios', () => {
    it('[AC11] generates a miss once, then serves it from the cache without calling the engine', async () => {
      const first = await ctx.service.getOrCreateAudio({ text: 'Do you like reading?', ...ARIA })
      const second = await ctx.service.getOrCreateAudio({ text: 'Do you like reading?', ...ARIA })

      expect(second).toEqual(first)
      expect(ctx.provider.synthesizeCalls).toBe(1)
      expect(ctx.rows).toHaveLength(1)
      expect(ctx.rows[0]).toMatchObject({ text: 'Do you like reading?', voiceCode: ARIA.voiceCode })
    })

    it('[AC11] reads a whole batch with one cache query and one URL query, keeping the input order', async () => {
      await ctx.service.getOrCreateAudio({ text: 'B', ...ARIA })
      ctx.repository.findByCacheKeys.mockClear()
      ctx.fileService.getPublicUrls.mockClear()

      const results = await ctx.service.getOrCreateAudios([
        { text: 'A', ...ARIA },
        { text: 'B', ...ARIA },
        { text: 'A', ...ARIA }
      ])

      expect(ctx.repository.findByCacheKeys).toHaveBeenCalledTimes(1)
      expect(ctx.fileService.getPublicUrls).toHaveBeenCalledTimes(1)
      expect(results[0]).toEqual(results[2])
      expect(results[1]).not.toEqual(results[0])
      expect(ctx.provider.synthesizeCalls).toBe(2)
    })

    it('[AC7] shares one synthesis between concurrent requests for the same text', async () => {
      ctx.provider.delayMs = 20

      const results = await Promise.all(
        Array.from({ length: 5 }, () => ctx.service.getOrCreateAudio({ text: 'Well done', ...ARIA }))
      )

      expect(ctx.provider.synthesizeCalls).toBe(1)
      expect(new Set(results.map((result) => result.fileId)).size).toBe(1)
    })

    it('[AC8] stores nothing when the engine fails', async () => {
      ctx.provider.failure = new Error('engine down')

      await expect(ctx.service.getOrCreateAudio({ text: 'Hi', ...ARIA })).rejects.toThrow('engine down')
      expect(ctx.fileService.storeBuffer).not.toHaveBeenCalled()
      expect(ctx.rows).toHaveLength(0)
    })

    it('[AC10] returns null for a failed item in partial mode and keeps the others', async () => {
      const cached = await ctx.service.getOrCreateAudio({ text: 'Cached', ...ARIA })
      ctx.provider.failure = new Error('down')

      const results = await ctx.service.getOrCreateAudios(
        [
          { text: 'Cached', ...ARIA },
          { text: 'New', ...ARIA }
        ],
        { partial: true }
      )

      expect(results).toEqual([cached, null])
    })

    it('[AC13] when another instance stored the key first, deletes its own file and returns the winner', async () => {
      const request = { text: 'Race', ...ARIA }
      const winnerFile = await ctx.fileService.storeBuffer()
      ctx.repository.findByCacheKeys.mockResolvedValueOnce([])
      ctx.rows.push({
        id: 'winner',
        cacheKey: buildTTSCacheKey(request),
        fileId: winnerFile.id,
        text: 'Race',
        voiceCode: ARIA.voiceCode
      })

      const result = await ctx.service.getOrCreateAudio(request)

      expect(result).toEqual({ fileId: winnerFile.id, audioUrl: winnerFile.url })
      expect(ctx.fileService.markDeleted).toHaveBeenCalledWith(['file-1'])
      expect(ctx.rows).toHaveLength(1)
    })

    it('deletes the stored file when the cache row cannot be written', async () => {
      ctx.repository.create.mockRejectedValueOnce(new Error('connection lost'))

      await expect(ctx.service.getOrCreateAudio({ text: 'Hi', ...ARIA })).rejects.toThrow('connection lost')
      expect(ctx.fileService.markDeleted).toHaveBeenCalledWith(['file-0'])
    })

    it('regenerates a cached row whose file is gone and points the row at the new file', async () => {
      const first = await ctx.service.getOrCreateAudio({ text: 'Lost', ...ARIA })
      ctx.files.delete(first.fileId)

      const second = await ctx.service.getOrCreateAudio({ text: 'Lost', ...ARIA })

      expect(second.fileId).not.toBe(first.fileId)
      expect(ctx.rows).toHaveLength(1)
      expect(ctx.rows[0].fileId).toBe(second.fileId)
    })

    it('when another instance replaced the lost file first, deletes its own file and returns theirs', async () => {
      const first = await ctx.service.getOrCreateAudio({ text: 'Lost', ...ARIA })
      ctx.files.delete(first.fileId)
      ctx.files.set('file-theirs', 'https://cdn/file-theirs.mp3')
      ctx.repository.updateOne.mockImplementationOnce(async () => {
        ctx.rows[0].fileId = 'file-theirs'
        return null
      })

      const second = await ctx.service.getOrCreateAudio({ text: 'Lost', ...ARIA })

      expect(second).toEqual({ fileId: 'file-theirs', audioUrl: 'https://cdn/file-theirs.mp3' })
      expect(ctx.fileService.markDeleted).toHaveBeenCalledWith(['file-1'])
    })
  })
})
