import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { Part2Question } from '~/modules/content/question/question.model'
import { QuestionVocabulary } from '~/modules/content/vocabulary/question-vocabulary.model'
import { Vocabulary } from '~/modules/content/vocabulary/vocabulary.model'
import { VoiceService } from '~/modules/content/voice/voice.service'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const asAdmin = {
  Authorization: `Bearer ${accessTokenFor([
    'VOCABULARY:CREATE',
    'VOCABULARY:UPDATE',
    'VOCABULARY:LIST',
    'VOCABULARY:DELETE'
  ])}`
}
const missing = 'a'.repeat(24)

const word = (overrides: object = {}) => ({
  text: 'bustling',
  type: 'ADJECTIVE',
  level: 'ADVANCED',
  meaningVi: 'nhộn nhịp',
  example: 'A bustling street.',
  ...overrides
})

describe('vocabulary', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    container.registerInstance(VoiceService, {
      getAudio: async (_voiceId: string, text: string) => ({ audioUrl: `https://audio/${text}` })
    } as never)
    await startMongo()
    await Promise.all([Vocabulary.init(), QuestionVocabulary.init()])
    app = createApp({ readinessChecks: {} })
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  const url = (path: string) => `/api/v1${path}`
  const post = (body: object) => request(app).post(url('/vocabulary')).set(asAdmin).send(body)
  const put = (path: string, body: object) => request(app).put(url(path)).set(asAdmin).send(body)
  const all = (query = '') =>
    request(app)
      .get(url(`/vocabulary/all?${query}`))
      .set(asAdmin)
  const newQuestion = async (content = 'Describe a place') =>
    String(
      (
        await Part2Question.create({
          content,
          normalizedContent: content.toLowerCase(),
          part: PART_KIND.TWO,
          category: 'PLACE'
        })
      )._id
    )

  it('[AC1, AC12] creates an ACTIVE word with its ipa, and without one', async () => {
    const full = await post(word({ ipa: '/ˈbʌslɪŋ/' }))
    const bare = await post(word({ text: 'break the ice', type: 'IDIOM' }))

    expect(full.status).toBe(201)
    expect(full.body.data).toMatchObject({
      text: 'bustling',
      type: 'ADJECTIVE',
      ipa: '/ˈbʌslɪŋ/',
      meaning: 'nhộn nhịp',
      status: 'ACTIVE',
      questionIds: []
    })
    expect(bare.body.data.ipa).toBeUndefined()
    expect((await post(word({ text: 'x', type: 'word' }))).status).toBe(422)
    expect(await Vocabulary.findOne().lean()).not.toHaveProperty('deletedAt')
  })

  it('[AC18] refuses a field longer than its limit', async () => {
    for (const overrides of [
      { text: 'a'.repeat(256) },
      { meaningVi: 'a'.repeat(501) },
      { example: 'a'.repeat(501) },
      { ipa: 'a'.repeat(101) },
      { questionIds: Array(201).fill(missing) }
    ]) {
      expect((await post(word(overrides))).status).toBe(422)
    }
  })

  it('[AC13] keeps one word per normalized text and type, also for two requests at once', async () => {
    const first = await post(word())
    expect((await post(word({ text: '  BUSTLING ' }))).status).toBe(409)
    expect((await post(word({ type: 'NOUN' }))).status).toBe(201)

    const noun = await all('type=NOUN')
    expect((await put(`/vocabulary/${noun.body.data[0].id}`, { type: 'ADJECTIVE' })).status).toBe(409)
    expect((await put(`/vocabulary/${first.body.data.id}`, { text: 'Bustling' })).status).toBe(200)

    const both = await Promise.all([post(word({ text: 'vivid' })), post(word({ text: 'vivid' }))])
    expect(both.map((res) => res.status).sort()).toEqual([201, 409])
  })

  it('[AC40] refuses to attach a word to a draft question, so a draft can be deleted without a dangling link', async () => {
    const draft = await newQuestion('Describe a draft place')
    await Part2Question.updateOne({ _id: draft }, { status: 'DRAFT' })

    expect((await post(word({ questionIds: [draft] }))).status).toBe(400)
    expect(await Vocabulary.countDocuments()).toBe(0)
  })

  it('[AC14] attaches one word to many questions and refuses an unknown one', async () => {
    const [first, second] = [await newQuestion(), await newQuestion('Describe a person')]

    const created = await post(word({ questionIds: [first, first, second] }))
    const id = created.body.data.id

    expect(created.body.data.questionIds.sort()).toEqual([first, second].sort())
    expect(await QuestionVocabulary.countDocuments()).toBe(2)
    expect((await post(word({ text: 'calm', questionIds: [missing] }))).status).toBe(400)
    expect(await Vocabulary.countDocuments()).toBe(1)

    const replaced = await put(`/vocabulary/${id}`, { questionIds: [second] })
    expect(replaced.body.data.questionIds).toEqual([second])
    expect((await all(`questionId=${second}`)).body.meta.total).toBe(1)
    expect((await all(`questionId=${first}`)).body.meta.total).toBe(0)
    expect((await put(`/vocabulary/${id}`, {})).status).toBe(422)
    expect((await put(`/vocabulary/${missing}`, { text: 'calm' })).status).toBe(404)
  })

  it('[AC15] deletes a word with its links', async () => {
    const id = (await post(word({ questionIds: [await newQuestion()] }))).body.data.id

    const removed = await request(app)
      .delete(url(`/vocabulary/${id}`))
      .set(asAdmin)

    expect(removed.status).toBe(200)
    expect(await Vocabulary.countDocuments()).toBe(0)
    expect(await QuestionVocabulary.countDocuments()).toBe(0)
    expect(
      (
        await request(app)
          .delete(url(`/vocabulary/${id}`))
          .set(asAdmin)
      ).status
    ).toBe(404)
  })

  it('[AC16] shows a learner the ACTIVE words of one question, paginated', async () => {
    const questionId = await newQuestion()
    const shown = (await post(word({ questionIds: [questionId], ipa: '/x/' }))).body.data.id
    const hidden = (await post(word({ text: 'calm', questionIds: [questionId] }))).body.data.id
    await post(word({ text: 'vivid' }))
    await put(`/vocabulary/${hidden}/status`, { status: 'INACTIVE' })

    const res = await request(app).get(url(`/vocabulary?questionId=${questionId}&level=ADVANCED`))
    expect(res.body.data).toEqual([
      {
        id: shown,
        questionId,
        text: 'bustling',
        type: 'ADJECTIVE',
        ipa: '/x/',
        meaning: 'nhộn nhịp',
        example: 'A bustling street.',
        level: 'ADVANCED'
      }
    ])
    expect(res.body.meta.total).toBe(1)
    expect((await request(app).get(url('/vocabulary'))).status).toBe(422)

    const audio = await request(app).get(url(`/vocabulary/${shown}/audio?voiceId=${missing}`))
    expect(audio.body.data).toEqual({ audioUrl: 'https://audio/bustling' })
    expect((await request(app).get(url(`/vocabulary/${hidden}/audio?voiceId=${missing}`))).status).toBe(404)
  })

  it('[AC17] asks for a login and then the permission on every admin route', async () => {
    const routes: ['get' | 'post' | 'put' | 'delete', string][] = [
      ['get', '/vocabulary/all'],
      ['post', '/vocabulary'],
      ['put', `/vocabulary/${missing}`],
      ['put', `/vocabulary/${missing}/status`],
      ['delete', `/vocabulary/${missing}`]
    ]
    const nobody = { Authorization: `Bearer ${accessTokenFor([])}` }

    for (const [method, path] of routes) {
      expect((await request(app)[method](url(path))).status, path).toBe(401)
      const refused = await request(app)[method](url(path)).set(nobody)
      expect([refused.status, refused.body.errorCode], path).toEqual([403, 'PERM_001'])
    }
  })
})
