import mongoose from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { createApp } from '~/main/app'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { Part2Question } from '~/modules/content/question/question.model'
import { VOICE_GENDER, VOICE_LIMITS, VOICE_PERMISSION, VOICE_STATUS } from '~/modules/content/voice/voice.constants'
import { Voice } from '~/modules/content/voice/voice.model'
import { VoiceService } from '~/modules/content/voice/voice.service'
import { FakeTTSProvider } from '~/modules/tts/adapters/fake-tts.provider'
import { TTS_TOKENS } from '~/modules/tts/tts.constants'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const bearer = (permissions: string[], isSuperAdmin = false) => ({
  Authorization: `Bearer ${accessTokenFor(permissions, isSuperAdmin)}`
})
const asAdmin = bearer([VOICE_PERMISSION.LIST.code, VOICE_PERMISSION.CREATE.code, VOICE_PERMISSION.UPDATE.code])

const seedVoice = (overrides: Record<string, unknown> = {}) =>
  Voice.create({
    name: 'Aria',
    voiceCode: 'en-US-AriaNeural',
    gender: VOICE_GENDER.FEMALE,
    locale: 'en-US',
    status: VOICE_STATUS.ACTIVE,
    isDefault: true,
    ...overrides
  })

describe('voice catalog', () => {
  let app: ReturnType<typeof createApp>
  let provider: FakeTTSProvider

  beforeAll(async () => {
    setupTestContainer()
    provider = container.resolve<FakeTTSProvider>(TTS_TOKENS.ITTSProvider)
    await startMongo()
    app = createApp({ readinessChecks: {} })
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    provider.reset()
  })

  describe('admin flow', () => {
    it('[AC1, AC4, AC11a, AC13, AC12, AC15, AC16] lists engine voices, creates, turns on, moves the default, turns the old default off', async () => {
      const engine = await request(app).get('/api/v1/voice/engine-voices').set(asAdmin).expect(200)
      expect(engine.body.data.map((voice: { voiceCode: string }) => voice.voiceCode)).toEqual([
        'en-GB-SoniaNeural',
        'en-US-AriaNeural',
        'en-US-GuyNeural'
      ])
      expect(engine.body.data.every((voice: { inCatalog: boolean }) => !voice.inCatalog)).toBe(true)

      const aria = await request(app)
        .post('/api/v1/voice')
        .set(asAdmin)
        .send({ voiceCode: 'en-us-arianeural', gender: 0, locale: 'fr-FR' })
        .expect(201)
      expect(aria.body.data).toMatchObject({
        voiceCode: 'en-US-AriaNeural',
        name: 'Aria',
        gender: VOICE_GENDER.FEMALE,
        locale: 'en-US',
        status: VOICE_STATUS.DRAFT,
        isDefault: false,
        speed: 1,
        pitch: 0
      })
      expect(aria.body.data).not.toHaveProperty('sampleAudioUrl')
      expect(provider.synthesizeCalls).toBe(1)

      const sample = await request(app).get(`/api/v1/voice/${aria.body.data.id}/sample-audio`).expect(200)
      expect(sample.body.data.audioUrl).not.toBe('')
      expect(provider.synthesizeCalls).toBe(1)
      expect((await request(app).get('/api/v1/voice').expect(200)).body.data).toEqual([])

      const ariaOn = await request(app)
        .put(`/api/v1/voice/${aria.body.data.id}/status`)
        .set(asAdmin)
        .send({ status: VOICE_STATUS.ACTIVE })
        .expect(200)
      expect(ariaOn.body.data).toMatchObject({ status: VOICE_STATUS.ACTIVE, isDefault: true })

      const guy = await request(app)
        .post('/api/v1/voice')
        .set(asAdmin)
        .send({ voiceCode: 'en-US-GuyNeural' })
        .expect(201)
      await request(app)
        .put(`/api/v1/voice/${guy.body.data.id}/status`)
        .set(asAdmin)
        .send({ status: VOICE_STATUS.ACTIVE })
        .expect(200)

      const offDefault = await request(app)
        .put(`/api/v1/voice/${aria.body.data.id}/status`)
        .set(asAdmin)
        .send({ status: VOICE_STATUS.INACTIVE })
      expect(offDefault.status).toBe(400)

      await request(app).put(`/api/v1/voice/${guy.body.data.id}/default`).set(asAdmin).expect(200)
      await request(app)
        .put(`/api/v1/voice/${aria.body.data.id}/status`)
        .set(asAdmin)
        .send({ status: VOICE_STATUS.INACTIVE })
        .expect(200)

      const defaults = await Voice.find({ isDefault: true }).lean()
      expect(defaults.map((voice) => voice.voiceCode)).toEqual(['en-US-GuyNeural'])
      const learner = await request(app).get('/api/v1/voice').expect(200)
      expect(learner.body.data).toEqual([
        expect.objectContaining({ voiceCode: 'en-US-GuyNeural', gender: VOICE_GENDER.MALE, isDefault: true })
      ])
      expect(learner.body.data[0]).not.toHaveProperty('status')

      const engineAfter = await request(app).get('/api/v1/voice/engine-voices').set(asAdmin).expect(200)
      expect(engineAfter.body.data.filter((voice: { inCatalog: boolean }) => voice.inCatalog)).toHaveLength(2)
    })

    it('[AC5, AC5b] rejects a bad format, a voice the engine lacks, a duplicate code and a duplicate name', async () => {
      await seedVoice()
      const create = (body: object) => request(app).post('/api/v1/voice').set(asAdmin).send(body)

      expect((await create({ voiceCode: 'en-US-Aria' })).status).toBe(422)
      expect((await create({ voiceCode: 'en-US-NobodyNeural' })).body.errorCode).toBe(ERROR_CODES.BAD_REQUEST.code)
      expect((await create({ voiceCode: 'fr-FR-DeniseNeural' })).status).toBe(400)
      expect((await create({ voiceCode: 'EN-US-ARIANEURAL' })).status).toBe(409)
      expect((await create({ voiceCode: 'en-US-GuyNeural', name: 'ARIA' })).status).toBe(409)
      expect(provider.synthesizeCalls).toBe(0)
    })

    it('[AC2, AC6] answers 503 when the engine is down and saves nothing', async () => {
      provider.failure = new AppError(ERROR_CODES.SERVICE_UNAVAILABLE)

      const engine = await request(app).get('/api/v1/voice/engine-voices').set(asAdmin)
      const create = await request(app).post('/api/v1/voice').set(asAdmin).send({ voiceCode: 'en-US-AriaNeural' })

      expect(engine.status).toBe(503)
      expect(create.status).toBe(503)
      expect(await Voice.countDocuments()).toBe(0)
    })

    it('[AC8, AC9, AC10] updates name, speed and pitch, ignores fields that cannot change, refuses an empty body', async () => {
      const voice = await seedVoice()

      const updated = await request(app)
        .put(`/api/v1/voice/${voice.id}`)
        .set(asAdmin)
        .send({ name: 'Aria Slow', speed: 0.9, pitch: -2, voiceCode: 'en-US-GuyNeural', gender: VOICE_GENDER.MALE })
        .expect(200)

      expect(updated.body.data).toMatchObject({
        name: 'Aria Slow',
        speed: 0.9,
        pitch: -2,
        voiceCode: 'en-US-AriaNeural',
        gender: VOICE_GENDER.FEMALE
      })
      expect(provider.synthesizeCalls).toBe(1)
      expect((await request(app).put(`/api/v1/voice/${voice.id}`).set(asAdmin).send({ voiceCode: 'x' })).status).toBe(
        422
      )
    })

    it('[AC40, AC45] deletes a draft voice only, and a draft never goes back from active', async () => {
      const live = await seedVoice()
      const draft = await seedVoice({
        voiceCode: 'en-US-GuyNeural',
        name: 'Guy',
        status: VOICE_STATUS.DRAFT,
        isDefault: false
      })
      const del = (id: string) => request(app).delete(`/api/v1/voice/${id}`).set(asAdmin)

      expect((await del(live.id)).status).toBe(409)
      expect(await Voice.countDocuments()).toBe(2)
      const status = (id: string, value: string) =>
        request(app).put(`/api/v1/voice/${id}/status`).set(asAdmin).send({ status: value })
      expect((await status(draft.id, VOICE_STATUS.INACTIVE)).status).toBe(400)
      expect((await status(draft.id, VOICE_STATUS.DRAFT)).status).toBe(422)
      expect((await del(draft.id)).status).toBe(200)
      expect((await del(draft.id)).status).toBe(404)
      expect(await Voice.countDocuments()).toBe(1)
    })
  })

  describe('admin list filter', () => {
    const names = (response: { body: { data: { name: string }[] } }) => response.body.data.map((voice) => voice.name)
    const list = (query = '') => request(app).get(`/api/v1/voice/all${query}`).set(asAdmin)

    beforeEach(async () => {
      await seedVoice()
      await seedVoice({
        name: 'Guy',
        voiceCode: 'en-US-GuyNeural',
        gender: VOICE_GENDER.MALE,
        isDefault: false
      })
      await seedVoice({
        name: 'Sonia',
        voiceCode: 'en-GB-SoniaNeural',
        locale: 'en-GB',
        isDefault: false
      })
      await seedVoice({
        name: 'Connor',
        voiceCode: 'en-IE-ConnorNeural',
        gender: VOICE_GENDER.MALE,
        locale: 'en-IE',
        status: VOICE_STATUS.INACTIVE,
        isDefault: false
      })
    })

    it('[AC4] lists every voice by name when no parameter is sent', async () => {
      expect(names(await list().expect(200))).toEqual(['Aria', 'Connor', 'Guy', 'Sonia'])
    })

    it('[AC1] searches the name and the voice code, ignoring case', async () => {
      expect(names(await list('?search=ARI').expect(200))).toEqual(['Aria'])
      expect(names(await list('?search=en-gb').expect(200))).toEqual(['Sonia'])
    })

    it('[AC1] takes the search literally and ignores a blank one', async () => {
      expect(names(await list('?search=en.us').expect(200))).toEqual([])
      expect(names(await list('?search=%20%20').expect(200))).toHaveLength(4)
    })

    it('[AC2] filters by accent and by gender, and combines them', async () => {
      expect(names(await list('?locale=en-US').expect(200))).toEqual(['Aria', 'Guy'])
      expect(names(await list('?gender=MALE').expect(200))).toEqual(['Connor', 'Guy'])
      expect(names(await list('?locale=en-US&gender=MALE').expect(200))).toEqual(['Guy'])
      expect(names(await list('?locale=en-US&gender=MALE&search=aria').expect(200))).toEqual([])
    })

    it('[AC2] still lists a voice that is off', async () => {
      expect(names(await list('?locale=en-IE').expect(200))).toEqual(['Connor'])
    })

    it('[AC3] answers 422 for a gender or an accent out of bounds, and drops an unknown key', async () => {
      await list('?gender=NEUTRAL').expect(422)
      await list(`?locale=${'x'.repeat(VOICE_LIMITS.LOCALE_MAX + 1)}`).expect(422)
      expect(names(await list('?status=INACTIVE').expect(200))).toHaveLength(4)
    })

    it('[AC5] leaves the learner list as it was: active voices only, no filter', async () => {
      const response = await request(app).get('/api/v1/voice?gender=MALE').expect(200)

      expect(names(response)).toEqual(['Aria', 'Guy', 'Sonia'])
    })
  })

  describe('permissions', () => {
    const id = '64b0000000000000000000aa'
    const routes = [
      { method: 'get', path: '/api/v1/voice/all', permission: VOICE_PERMISSION.LIST.code },
      { method: 'get', path: '/api/v1/voice/engine-voices', permission: VOICE_PERMISSION.LIST.code },
      { method: 'post', path: '/api/v1/voice', permission: VOICE_PERMISSION.CREATE.code },
      { method: 'put', path: `/api/v1/voice/${id}`, permission: VOICE_PERMISSION.UPDATE.code },
      { method: 'delete', path: `/api/v1/voice/${id}`, permission: VOICE_PERMISSION.UPDATE.code },
      { method: 'put', path: `/api/v1/voice/${id}/status`, permission: VOICE_PERMISSION.UPDATE.code },
      { method: 'put', path: `/api/v1/voice/${id}/default`, permission: VOICE_PERMISSION.UPDATE.code }
    ] as const
    const others = (own: string) =>
      Object.values(VOICE_PERMISSION)
        .flatMap((entry) => ('code' in entry ? [entry.code] : []))
        .filter((code) => code !== own)

    it.each(routes)('[AC3] $method $path needs a login, then $permission', async ({ method, path, permission }) => {
      const call = () => request(app)[method](path).send({})

      expect((await call()).status).toBe(401)
      expect((await call().set(bearer([]))).status).toBe(403)
      expect((await call().set(bearer(others(permission)))).status).toBe(403)
      expect([200, 400, 404, 422]).toContain((await call().set(bearer([permission]))).status)
      expect([200, 400, 404, 422]).toContain((await call().set(bearer([], true))).status)
    })

    it('[AC3, AC19] keeps the learner routes public', async () => {
      const voice = await seedVoice()

      await request(app).get('/api/v1/voice').expect(200)
      await request(app).get('/api/v1/voice/default').expect(200)
      await request(app).get(`/api/v1/voice/${voice.id}/sample-audio`).expect(200)
    })
  })

  describe('learner fallback', () => {
    it('[AC17] plays question audio in the default voice when the requested voice is off or unknown', async () => {
      const aria = await seedVoice()
      const guy = await seedVoice({
        name: 'Guy',
        voiceCode: 'en-US-GuyNeural',
        gender: VOICE_GENDER.MALE,
        status: VOICE_STATUS.INACTIVE,
        isDefault: false
      })
      const question = await Part2Question.create({
        content: 'Describe a place',
        normalizedContent: 'describe a place',
        part: PART_KIND.TWO,
        category: 'PLACE',
        bulletPoints: []
      })
      const audio = (voiceId: string) =>
        request(app).get(`/api/v1/question/${question._id}/audio`).query({ voiceId }).expect(200)

      const fromOff = await audio(guy.id)
      const fromDefault = await audio(aria.id)
      const fromUnknown = await audio(String(new mongoose.Types.ObjectId()))

      expect(fromOff.body.data.audioUrl).toBe(fromDefault.body.data.audioUrl)
      expect(fromUnknown.body.data.audioUrl).toBe(fromDefault.body.data.audioUrl)
      expect(provider.synthesizeCalls).toBe(1)
    })

    it('[AC16, AC18a] refuses to select an off voice but still plays its sample', async () => {
      await seedVoice()
      const guy = await seedVoice({
        name: 'Guy',
        voiceCode: 'en-US-GuyNeural',
        status: VOICE_STATUS.INACTIVE,
        isDefault: false
      })

      const select = await request(app)
        .put('/api/v1/account/select-voice')
        .set(bearer([]))
        .send({ selectedVoiceId: guy.id })

      expect(select.status).toBe(404)
      expect((await request(app).get(`/api/v1/voice/${guy.id}/sample-audio`)).status).toBe(200)
    })

    describe('[AC20] query count', () => {
      const voiceQueries: string[] = []

      beforeEach(() => {
        voiceQueries.length = 0
        mongoose.set('debug', (collection: string, method: string) => {
          if (collection === Voice.collection.name) voiceQueries.push(method)
        })
      })
      afterEach(() => {
        mongoose.set('debug', false)
      })

      it('[AC20] resolves a voice in one query, with or without the fallback', async () => {
        const aria = await seedVoice()
        const guy = await seedVoice({
          name: 'Guy',
          voiceCode: 'en-US-GuyNeural',
          status: VOICE_STATUS.INACTIVE,
          isDefault: false
        })
        const voiceService = container.resolve(VoiceService)
        voiceQueries.length = 0

        await voiceService.resolveVoice(aria.id)
        await voiceService.resolveVoice(guy.id)

        expect(voiceQueries).toEqual(['find', 'find'])
      })
    })
  })
})
