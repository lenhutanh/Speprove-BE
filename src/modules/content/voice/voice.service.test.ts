import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { PROVIDER_VOICE_GENDER, ProviderVoice, TTSService } from '~/modules/tts/public'
import { VOICE_GENDER, VOICE_LIMITS, VOICE_STATUS } from './voice.constants'
import { VoiceMapper } from './voice.mapper'
import { IVoiceRepository } from './voice.repository.interface'
import { VoiceService } from './voice.service'
import { VOICE_ADMIN_LIST, VOICE_LIST } from './voice.validation'

type Row = {
  id: string
  name: string
  voiceCode: string
  gender: string
  locale: string
  speed: number
  pitch: number
  status: string
  isDefault: boolean
  createdAt: Date
  updatedAt: Date
}

const matches = (row: Row, filter: Record<string, unknown>) =>
  Object.entries(filter).every(([key, expected]) => {
    const actual = key === '_id' ? row.id : row[key as keyof Row]
    if (expected && typeof expected === 'object' && '$ne' in expected) return actual !== expected.$ne
    return actual === expected
  })

const engineVoice = (voiceCode: string, name: string, gender: ProviderVoice['gender'], localeName: string) => ({
  voiceCode,
  name,
  gender,
  locale: voiceCode.split('-').slice(0, 2).join('-'),
  localeName
})

const ENGINE_VOICES: ProviderVoice[] = [
  engineVoice('en-US-AriaNeural', 'Aria', PROVIDER_VOICE_GENDER.FEMALE, 'English (United States)'),
  engineVoice('en-US-GuyNeural', 'Guy', PROVIDER_VOICE_GENDER.MALE, 'English (United States)'),
  engineVoice('en-GB-SoniaNeural', 'Sonia', PROVIDER_VOICE_GENDER.FEMALE, 'English (United Kingdom)'),
  engineVoice('fr-FR-DeniseNeural', 'Denise', PROVIDER_VOICE_GENDER.FEMALE, 'French (France)')
]

const duplicateKey = () => Object.assign(new Error('E11000'), { code: 11000 })

const setup = () => {
  const rows: Row[] = []
  let nextId = 0

  const insert = (data: Partial<Row>): Row => {
    const row: Row = {
      id: `voice-${nextId++}`,
      name: 'Aria',
      voiceCode: 'en-US-AriaNeural',
      gender: VOICE_GENDER.FEMALE,
      locale: 'en-US',
      speed: 1,
      pitch: 0,
      status: VOICE_STATUS.INACTIVE,
      isDefault: false,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data
    }
    if (row.isDefault && rows.some((other) => other.isDefault)) throw duplicateKey()
    rows.push(row)
    return row
  }

  const apply = (row: Row, update: Partial<Row>) => {
    if (update.isDefault && rows.some((other) => other !== row && other.isDefault)) throw duplicateKey()
    Object.assign(row, update)
    return { ...row }
  }

  const repository = {
    findById: vi.fn(async (id: string) => rows.find((row) => row.id === id) ?? null),
    findOne: vi.fn(async (filter: Record<string, unknown>) => rows.find((row) => matches(row, filter)) ?? null),
    findByNameIgnoringCase: vi.fn(
      async (name: string) => rows.find((row) => row.name.toLowerCase() === name.toLowerCase()) ?? null
    ),
    findActiveOrDefault: vi.fn(async (id: string) => {
      const active = rows.filter((row) => row.status === VOICE_STATUS.ACTIVE)
      return {
        requested: active.find((row) => row.id === id) ?? null,
        fallback: active.find((row) => row.isDefault) ?? null
      }
    }),
    listAll: vi.fn(async (_config: unknown, _query: unknown = {}, where: Record<string, unknown> = {}) =>
      rows.filter((row) => matches(row, where))
    ),
    count: vi.fn(async (filter: Record<string, unknown>) => rows.filter((row) => matches(row, filter)).length),
    create: vi.fn(async (data: Partial<Row>) => ({ ...insert(data) })),
    updateById: vi.fn(async (id: string, update: Partial<Row>) => {
      const row = rows.find((item) => item.id === id)
      return row ? apply(row, update) : null
    }),
    updateOne: vi.fn(async (filter: Record<string, unknown>, update: Partial<Row>) => {
      const row = rows.find((item) => matches(item, filter))
      return row ? apply(row, update) : null
    }),
    updateMany: vi.fn(async (filter: Record<string, unknown>, update: Partial<Row>) => {
      const hits = rows.filter((row) => matches(row, filter))
      hits.forEach((row) => Object.assign(row, update))
      return { matched: hits.length, modified: hits.length }
    })
  }

  const tts = {
    listVoices: vi.fn(async () => ENGINE_VOICES),
    getOrCreateAudio: vi.fn(async (request: { voiceCode: string; speed: number; pitch: number }) => ({
      fileId: 'file',
      audioUrl: `https://cdn/${request.voiceCode}-${request.speed}-${request.pitch}.mp3`
    })),
    getOrCreateAudios: vi.fn(async (requests: { voiceCode: string }[]) =>
      requests.map((request) => ({ fileId: 'file', audioUrl: `https://cdn/${request.voiceCode}.mp3` }))
    )
  }
  const transactionRunner = { run: vi.fn(<T>(work: () => Promise<T>) => work()) }

  const service = new VoiceService(
    repository as unknown as IVoiceRepository,
    transactionRunner as unknown as ITransactionRunner,
    new VoiceMapper(),
    tts as unknown as TTSService
  )
  return { service, repository, tts, rows, insert, transactionRunner }
}

const expectAppError = async (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ code })

describe('VoiceService', () => {
  let ctx: ReturnType<typeof setup>

  beforeEach(() => {
    ctx = setup()
  })

  describe('listAll', () => {
    it('[AC1, AC2] gives the query to the admin list and maps every voice', async () => {
      ctx.insert({ name: 'Aria' })
      const query = { search: 'ar', locale: 'en-US', gender: VOICE_GENDER.FEMALE }

      const voices = await ctx.service.listAll(query)

      expect(ctx.repository.listAll).toHaveBeenCalledWith(VOICE_ADMIN_LIST, query)
      expect(voices.map((voice) => voice.name)).toEqual(['Aria'])
    })

    it('[AC4] reads the whole catalog when no query is sent', async () => {
      await ctx.service.listAll()

      expect(ctx.repository.listAll).toHaveBeenCalledWith(VOICE_ADMIN_LIST, {})
    })

    it('[AC5] keeps the learner list on its own list, active voices only', async () => {
      await ctx.service.getList()

      expect(ctx.repository.listAll).toHaveBeenCalledWith(VOICE_LIST, {}, { status: VOICE_STATUS.ACTIVE })
    })
  })

  describe('listEngineVoices', () => {
    it('[AC1] lists English engine voices only, sorted, and marks those already in the catalog', async () => {
      ctx.insert({ voiceCode: 'en-US-GuyNeural', name: 'Guy' })

      const voices = await ctx.service.listEngineVoices()

      expect(voices.map((voice) => voice.voiceCode)).toEqual([
        'en-GB-SoniaNeural',
        'en-US-AriaNeural',
        'en-US-GuyNeural'
      ])
      expect(voices.find((voice) => voice.voiceCode === 'en-US-GuyNeural')).toMatchObject({
        inCatalog: true,
        gender: VOICE_GENDER.MALE
      })
      expect(voices.find((voice) => voice.voiceCode === 'en-US-AriaNeural')?.inCatalog).toBe(false)
    })

    it('[AC1] leaves out engine codes that do not match the voice code rule', async () => {
      const odd: ProviderVoice = {
        voiceCode: 'en-US-Odd:DragonHD',
        name: 'Odd',
        gender: PROVIDER_VOICE_GENDER.MALE,
        locale: 'en-US',
        localeName: 'English (United States)'
      }
      ctx.tts.listVoices.mockResolvedValueOnce([odd])

      expect(await ctx.service.listEngineVoices()).toEqual([])
    })

    it('[AC2] fails when the engine fails', async () => {
      const failure = new Error('engine down')
      ctx.tts.listVoices.mockRejectedValueOnce(failure)

      await expect(ctx.service.listEngineVoices()).rejects.toBe(failure)
    })
  })

  describe('createNew', () => {
    it('[AC4, AC4a] creates an inactive voice from the engine data, with its sample generated first', async () => {
      const voice = await ctx.service.createNew({ voiceCode: 'en-gb-sonianeural', speed: 1.1 })

      expect(voice).toMatchObject({
        voiceCode: 'en-GB-SoniaNeural',
        name: 'Sonia',
        gender: VOICE_GENDER.FEMALE,
        locale: 'en-GB',
        speed: 1.1,
        pitch: 0,
        status: VOICE_STATUS.INACTIVE,
        isDefault: false
      })
      expect(ctx.tts.getOrCreateAudio.mock.invocationCallOrder[0]).toBeLessThan(
        ctx.repository.create.mock.invocationCallOrder[0]
      )
    })

    it('[AC4a, AC5] rejects a voice the engine does not offer, or a non-English one', async () => {
      await expectAppError(ctx.service.createNew({ voiceCode: 'en-US-NobodyNeural' }), ERROR_CODES.BAD_REQUEST.code)
      await expectAppError(ctx.service.createNew({ voiceCode: 'fr-FR-DeniseNeural' }), ERROR_CODES.BAD_REQUEST.code)
      expect(ctx.repository.create).not.toHaveBeenCalled()
    })

    it('[AC4a, AC5] rejects a voice already in the catalog, whatever the case and status', async () => {
      ctx.insert({ voiceCode: 'en-US-AriaNeural', status: VOICE_STATUS.INACTIVE })

      await expectAppError(ctx.service.createNew({ voiceCode: 'EN-US-ARIANEURAL' }), ERROR_CODES.DUPLICATE_ENTRY.code)
      expect(ctx.tts.getOrCreateAudio).not.toHaveBeenCalled()
    })

    it('[AC5b] rejects a name already used, ignoring case, before calling the engine for a sample', async () => {
      ctx.insert({ voiceCode: 'en-US-GuyNeural', name: 'sonia' })

      await expectAppError(ctx.service.createNew({ voiceCode: 'en-GB-SoniaNeural' }), ERROR_CODES.DUPLICATE_ENTRY.code)
      await expectAppError(
        ctx.service.createNew({ voiceCode: 'en-GB-SoniaNeural', name: 'SONIA' }),
        ERROR_CODES.DUPLICATE_ENTRY.code
      )
      expect(ctx.tts.getOrCreateAudio).not.toHaveBeenCalled()
    })

    it('[AC5b] asks for a name when the engine name breaks the name bounds', async () => {
      ctx.tts.listVoices.mockResolvedValueOnce([
        {
          voiceCode: 'en-US-LongNeural',
          name: 'x'.repeat(VOICE_LIMITS.NAME_MAX + 1),
          gender: PROVIDER_VOICE_GENDER.MALE,
          locale: 'en-US',
          localeName: 'English (United States)'
        }
      ])

      await expectAppError(ctx.service.createNew({ voiceCode: 'en-US-LongNeural' }), ERROR_CODES.BAD_REQUEST.code)
    })

    it('[AC6] saves nothing when the sample cannot be generated', async () => {
      const failure = new Error('engine down')
      ctx.tts.getOrCreateAudio.mockRejectedValueOnce(failure)

      await expect(ctx.service.createNew({ voiceCode: 'en-GB-SoniaNeural' })).rejects.toBe(failure)
      expect(ctx.repository.create).not.toHaveBeenCalled()
    })
  })

  describe('update', () => {
    it('[AC8] renames without calling the engine, whatever the status', async () => {
      const row = ctx.insert({ status: VOICE_STATUS.ACTIVE })

      const voice = await ctx.service.update(row.id, { name: 'Aria Two' })

      expect(voice.name).toBe('Aria Two')
      expect(ctx.tts.getOrCreateAudio).not.toHaveBeenCalled()
    })

    it('[AC5b, AC8] keeps its own name in another case', async () => {
      const row = ctx.insert({ name: 'aria' })

      expect((await ctx.service.update(row.id, { name: 'Aria' })).name).toBe('Aria')
    })

    it('[AC9] generates the sample for new speed or pitch before saving', async () => {
      const row = ctx.insert({})

      const voice = await ctx.service.update(row.id, { speed: 1.2, pitch: 5 })

      expect(voice).toMatchObject({ speed: 1.2, pitch: 5 })
      expect(ctx.tts.getOrCreateAudio).toHaveBeenCalledWith(expect.objectContaining({ speed: 1.2, pitch: 5 }))
    })

    it('[AC9] leaves the voice unchanged when the new sample fails', async () => {
      const row = ctx.insert({})
      ctx.tts.getOrCreateAudio.mockRejectedValueOnce(new Error('engine down'))

      await expect(ctx.service.update(row.id, { speed: 1.5 })).rejects.toThrow('engine down')
      expect(ctx.rows[0].speed).toBe(1)
      expect(ctx.repository.updateById).not.toHaveBeenCalled()
    })

    it('[AC5b, AC8] rejects a name used by another voice', async () => {
      const row = ctx.insert({})
      ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural' })

      await expectAppError(ctx.service.update(row.id, { name: 'guy' }), ERROR_CODES.DUPLICATE_ENTRY.code)
    })

    it('[AC8] answers 404 for an unknown voice', async () => {
      await expectAppError(ctx.service.update('missing', { name: 'X' }), ERROR_CODES.NOT_FOUND.code)
    })
  })

  describe('setStatus', () => {
    it('[AC11a] makes the first voice turned on the default', async () => {
      const row = ctx.insert({})

      const voice = await ctx.service.setStatus(row.id, VOICE_STATUS.ACTIVE)

      expect(voice).toMatchObject({ status: VOICE_STATUS.ACTIVE, isDefault: true })
    })

    it('[AC11] does not move the default when another voice is turned on', async () => {
      ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const second = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural' })

      const voice = await ctx.service.setStatus(second.id, VOICE_STATUS.ACTIVE)

      expect(voice).toMatchObject({ status: VOICE_STATUS.ACTIVE, isDefault: false })
    })

    it('[AC11a] makes an already active voice the default when none exists', async () => {
      const row = ctx.insert({ status: VOICE_STATUS.ACTIVE })

      expect((await ctx.service.setStatus(row.id, VOICE_STATUS.ACTIVE)).isDefault).toBe(true)
    })

    it('[AC11a] keeps the other voice as default when it won the race to become default', async () => {
      const row = ctx.insert({})
      ctx.repository.updateOne.mockRejectedValueOnce(duplicateKey())

      const voice = await ctx.service.setStatus(row.id, VOICE_STATUS.ACTIVE)

      expect(voice).toMatchObject({ status: VOICE_STATUS.ACTIVE, isDefault: false })
    })

    it('[AC11] turns a voice off, and does nothing when it is already off', async () => {
      ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const other = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural', status: VOICE_STATUS.ACTIVE })

      expect((await ctx.service.setStatus(other.id, VOICE_STATUS.INACTIVE)).status).toBe(VOICE_STATUS.INACTIVE)
      expect((await ctx.service.setStatus(other.id, VOICE_STATUS.INACTIVE)).status).toBe(VOICE_STATUS.INACTIVE)
    })

    it('[AC12] refuses to turn off the default voice', async () => {
      const row = ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })

      await expectAppError(ctx.service.setStatus(row.id, VOICE_STATUS.INACTIVE), ERROR_CODES.BAD_REQUEST.code)
      expect(ctx.rows[0].status).toBe(VOICE_STATUS.ACTIVE)
    })
  })

  describe('setDefault', () => {
    it('[AC13] moves the default to another active voice in one transaction', async () => {
      const first = ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const second = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural', status: VOICE_STATUS.ACTIVE })

      const voice = await ctx.service.setDefault(second.id)

      expect(voice.isDefault).toBe(true)
      expect(ctx.rows.find((row) => row.id === first.id)?.isDefault).toBe(false)
      expect(ctx.transactionRunner.run).toHaveBeenCalledTimes(1)
    })

    it('[AC13] refuses an inactive voice', async () => {
      const row = ctx.insert({})

      await expectAppError(ctx.service.setDefault(row.id), ERROR_CODES.BAD_REQUEST.code)
    })

    it('[AC13] throws inside the transaction when the voice was turned off meanwhile, so the unset is rolled back', async () => {
      ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const second = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural', status: VOICE_STATUS.ACTIVE })
      ctx.repository.updateOne.mockResolvedValueOnce(null)

      await expectAppError(ctx.service.setDefault(second.id), ERROR_CODES.BAD_REQUEST.code)
      await expect(ctx.transactionRunner.run.mock.results[0].value).rejects.toMatchObject({
        code: ERROR_CODES.BAD_REQUEST.code
      })
    })
  })

  describe('resolveVoice', () => {
    it('[AC17] uses the requested voice when it is active', async () => {
      ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const guy = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural', status: VOICE_STATUS.ACTIVE })

      expect((await ctx.service.resolveVoice(guy.id)).id).toBe(guy.id)
    })

    it('[AC17] falls back to the default for an off or unknown voice', async () => {
      const aria = ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const guy = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural' })

      expect((await ctx.service.resolveVoice(guy.id)).id).toBe(aria.id)
      expect((await ctx.service.resolveVoice('missing')).id).toBe(aria.id)
    })

    it('[AC17] answers 404 when no default exists', async () => {
      await expectAppError(ctx.service.resolveVoice('missing'), ERROR_CODES.NOT_FOUND.code)
    })

    it('[AC17] generates audio with the resolved voice', async () => {
      ctx.insert({ status: VOICE_STATUS.ACTIVE, isDefault: true })
      const guy = ctx.insert({ name: 'Guy', voiceCode: 'en-US-GuyNeural' })

      const audio = await ctx.service.getAudio(guy.id, 'Hello')

      expect(audio.audioUrl).toBe('https://cdn/en-US-AriaNeural-1-0.mp3')
    })
  })

  describe('getSampleAudio', () => {
    it('[AC16] plays the sample of any voice, on or off', async () => {
      const row = ctx.insert({ status: VOICE_STATUS.INACTIVE })

      expect(await ctx.service.getSampleAudio(row.id)).toEqual({
        audioUrl: 'https://cdn/en-US-AriaNeural-1-0.mp3'
      })
    })
  })
})
