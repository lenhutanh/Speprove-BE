import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TOKENS } from '~/core/di/di.constants'
import { STATUS } from '~/core/persistence/status.constants'
import { createApp } from '~/main/app'
import { GENDER_KIND } from '~/modules/content/voice/voice.constants'
import { Voice } from '~/modules/content/voice/voice.model'
import { InMemoryStorageProvider } from '~/modules/file/adapters/storage/in-memory-storage.provider'
import { FILE_TOKENS } from '~/modules/file/file.constants'
import { File } from '~/modules/file/file.model'
import { FILE_STATUS, FileService } from '~/modules/file/public'
import { FakeTTSProvider } from '~/modules/tts/adapters/fake-tts.provider'
import { GeneratedAudio } from '~/modules/tts/generated-audio.model'
import { IGeneratedAudioRepository } from '~/modules/tts/generated-audio.repository.interface'
import { TTSService } from '~/modules/tts/public'
import { TTS_TOKENS } from '~/modules/tts/tts.constants'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'

const ARIA = { voiceCode: 'en-US-AriaNeural', speed: 1, pitch: 0 }

describe('generated audio', () => {
  let provider: FakeTTSProvider
  let storage: InMemoryStorageProvider

  const newService = () =>
    new TTSService(
      provider,
      container.resolve<IGeneratedAudioRepository>(TOKENS.IGeneratedAudioRepository),
      container.resolve(FileService)
    )

  beforeAll(async () => {
    setupTestContainer()
    provider = container.resolve<FakeTTSProvider>(TTS_TOKENS.ITTSProvider)
    storage = container.resolve<InMemoryStorageProvider>(FILE_TOKENS.IStorageProvider)
    await startMongo()
  })

  afterAll(stopMongo)

  beforeEach(async () => {
    await resetMongo()
    storage.clear()
    provider.reset()
  })

  it('[AC11] stores a miss as public TTS audio, then serves it without calling the engine', async () => {
    const tts = newService()

    const first = await tts.getOrCreateAudio({ text: 'Do you like reading?', ...ARIA })
    const second = await tts.getOrCreateAudio({ text: 'Do you  like reading? ', ...ARIA })

    expect(second).toEqual(first)
    expect(provider.synthesizeCalls).toBe(1)
    expect(await GeneratedAudio.countDocuments()).toBe(1)
    expect(await File.findById(first.fileId).lean()).toMatchObject({ purpose: 'TTS_AUDIO', status: FILE_STATUS.READY })
  })

  it('[AC13] keeps one row when two instances generate the same text and deletes the losing file', async () => {
    provider.delayMs = 20

    const [a, b] = await Promise.all([
      newService().getOrCreateAudio({ text: 'Race', ...ARIA }),
      newService().getOrCreateAudio({ text: 'Race', ...ARIA })
    ])

    expect(a).toEqual(b)
    expect(await GeneratedAudio.countDocuments()).toBe(1)
    const files = await File.find({}).lean()
    expect(files.map((file) => file.status).sort()).toEqual([FILE_STATUS.DELETED, FILE_STATUS.READY])
  })

  it('[AC16] lists voices without generating samples, then shows a sample once it was played', async () => {
    const voices = await Voice.insertMany(
      ['en-US-AriaNeural', 'en-US-GuyNeural', 'en-GB-SoniaNeural'].map((voiceCode, index) => ({
        name: `Voice ${index}`,
        voiceCode,
        gender: GENDER_KIND.FEMALE,
        locale: voiceCode.slice(0, 5),
        speed: 1,
        pitch: 0,
        status: STATUS.ACTIVE,
        isDefault: index === 0
      }))
    )
    const app = createApp({ readinessChecks: {} })

    const cold = await request(app).get('/api/v1/voice').expect(200)
    expect(cold.body.data.map((voice: { sampleAudioUrl: string }) => voice.sampleAudioUrl)).toEqual(['', '', ''])
    expect(provider.synthesizeCalls).toBe(0)

    for (const voice of voices) await request(app).get(`/api/v1/voice/${voice.id}/sample-audio`).expect(200)

    const warm = await request(app).get('/api/v1/voice').expect(200)

    expect(warm.body.data.every((voice: { sampleAudioUrl: string }) => voice.sampleAudioUrl !== '')).toBe(true)
  })
})
