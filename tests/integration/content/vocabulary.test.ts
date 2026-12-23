import { Types } from 'mongoose'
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
    'VOCABULARY:VIEW',
    'VOCABULARY:DELETE'
  ])}`
}
const asReader = { Authorization: `Bearer ${accessTokenFor(['VOCABULARY:LIST', 'VOCABULARY:VIEW', 'QUESTION:LIST'])}` }
const missing = 'a'.repeat(24)

const word = (overrides: object = {}) => ({
  text: 'bustling',
  type: 'ADJECTIVE',
  cefr: 'C1',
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
    const full = await post(word({ ipaUs: '/ˈbʌslɪŋ/' }))
    const bare = await post(word({ text: 'break the ice', type: 'IDIOM' }))

    expect(full.status).toBe(201)
    expect(full.body.data).toMatchObject({
      text: 'bustling',
      type: 'ADJECTIVE',
      ipaUs: '/ˈbʌslɪŋ/',
      meaning: 'nhộn nhịp',
      status: 'ACTIVE',
      questionIds: []
    })
    expect(bare.body.data.ipaUs).toBeUndefined()
    expect((await post(word({ text: 'x', type: 'word' }))).status).toBe(422)
    expect(await Vocabulary.findOne().lean()).not.toHaveProperty('deletedAt')
  })

  it('[AC18] refuses a field longer than its limit', async () => {
    for (const overrides of [
      { text: 'a'.repeat(256) },
      { meaningVi: 'a'.repeat(501) },
      { example: 'a'.repeat(501) },
      { ipaUs: 'a'.repeat(101) },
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
    const shown = (await post(word({ questionIds: [questionId], ipaUs: '/x/' }))).body.data.id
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
        ipaUs: '/x/',
        meaning: 'nhộn nhịp',
        example: 'A bustling street.',
        level: 'ADVANCED',
        cefr: 'C1'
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
      ['delete', `/vocabulary/${missing}`],
      ['get', `/vocabulary/counts?questionIds=${missing}`],
      ['get', `/vocabulary/${missing}`],
      ['get', `/vocabulary/${missing}/questions`],
      ['post', '/vocabulary/links'],
      ['delete', `/vocabulary/${missing}/questions/${missing}`],
      ['post', '/vocabulary/import']
    ]
    const nobody = { Authorization: `Bearer ${accessTokenFor([])}` }

    for (const [method, path] of routes) {
      expect((await request(app)[method](url(path))).status, path).toBe(401)
      const refused = await request(app)[method](url(path)).set(nobody)
      expect([refused.status, refused.body.errorCode], path).toEqual([403, 'PERM_001'])
    }
  })

  const get = (path: string) => request(app).get(url(path)).set(asReader)
  const link = (vocabularyIds: string[], questionIds: string[]) =>
    request(app).post(url('/vocabulary/links')).set(asAdmin).send({ vocabularyIds, questionIds })
  const unlink = (id: string, questionId: string) =>
    request(app)
      .delete(url(`/vocabulary/${id}/questions/${questionId}`))
      .set(asAdmin)
  const importWords = (questionId: string, words: object[]) =>
    request(app).post(url('/vocabulary/import')).set(asAdmin).send({ questionId, words })
  const idOf = async (overrides: object = {}) => (await post(word(overrides))).body.data.id as string

  it('[AC24, AC25] derives the level from the CEFR code and filters by the code', async () => {
    for (const [cefr, level] of [
      ['A1', 'BASIC'],
      ['A2', 'BASIC'],
      ['B1', 'INTERMEDIATE'],
      ['B2', 'INTERMEDIATE'],
      ['C1', 'ADVANCED'],
      ['C2', 'ADVANCED']
    ]) {
      const res = await post(word({ text: `word ${cefr}`, cefr, level: 'BASIC' }))
      expect(res.body.data).toMatchObject({ cefr, level })
    }
    expect((await post(word({ cefr: undefined }))).status).toBe(422)

    const onlyB2 = await all('cefr=B2')
    expect(onlyB2.body.data.map((item: { text: string }) => item.text)).toEqual(['word B2'])

    const moved = await put(`/vocabulary/${onlyB2.body.data[0].id}`, { cefr: 'A2' })
    expect(moved.body.data).toMatchObject({ cefr: 'A2', level: 'BASIC' })
  })

  it('[AC6] removes the IPA when it is sent empty, and keeps it when it is not sent', async () => {
    const id = await idOf({ ipaUs: '/x/' })

    expect((await put(`/vocabulary/${id}`, { meaningVi: 'đông đúc' })).body.data.ipaUs).toBe('/x/')
    expect((await put(`/vocabulary/${id}`, { ipaUs: '' })).body.data.ipaUs).toBeUndefined()
    expect(await Vocabulary.findById(id).lean()).not.toHaveProperty('ipaUs')
    expect((await post(word({ text: 'calm', ipaUs: '' }))).status).toBe(422)
  })

  it('[AC29] keeps the US and UK sounds apart, always between slashes', async () => {
    const res = await post(word({ ipaUs: ' skedʒ.uːl ', ipaUk: '[ʃedʒ.uːl]' }))
    expect(res.body.data).toMatchObject({ ipaUs: '/skedʒ.uːl/', ipaUk: '/ʃedʒ.uːl/' })

    const cleared = await put(`/vocabulary/${res.body.data.id}`, { ipaUk: '' })
    expect(cleared.body.data.ipaUs).toBe('/skedʒ.uːl/')
    expect(cleared.body.data.ipaUk).toBeUndefined()
    expect((await post(word({ text: 'calm', ipaUk: '//' }))).status).toBe(422)
    expect((await post(word({ text: 'calm', ipaUk: 'a'.repeat(99) }))).status).toBe(422)
  })

  it('[AC20] links words and questions without touching the other links', async () => {
    const [first, second] = [await newQuestion(), await newQuestion('Describe a person')]
    const [busy, calm] = [await idOf({ questionIds: [first] }), await idOf({ text: 'calm' })]

    expect((await link([busy, calm], [first])).body.data).toEqual({ linked: 1, skipped: 1 })
    expect((await link([busy], [first, second])).body.data).toEqual({ linked: 1, skipped: 1 })
    expect(await QuestionVocabulary.countDocuments()).toBe(3)

    expect((await link([missing], [first])).status).toBe(404)
    expect((await link([busy], [missing])).status).toBe(404)
    await Part2Question.updateOne({ _id: second }, { status: 'DRAFT' })
    expect((await link([calm], [second])).status).toBe(404)
    expect((await link([busy, calm], [first, second])).status).toBe(422)
    expect((await link([], [first])).status).toBe(422)
    expect(await QuestionVocabulary.countDocuments()).toBe(3)
  })

  it('[AC20] refuses a word on more than 200 questions', async () => {
    const id = await idOf()
    await QuestionVocabulary.insertMany(
      Array.from({ length: 200 }, () => ({ vocabularyId: id, questionId: new Types.ObjectId() }))
    )

    expect((await link([id], [await newQuestion()])).status).toBe(400)
    expect(await QuestionVocabulary.countDocuments()).toBe(200)
  })

  it('[AC21] removes one link only', async () => {
    const [first, second] = [await newQuestion(), await newQuestion('Describe a person')]
    const id = await idOf({ questionIds: [first, second] })

    expect((await unlink(id, first)).status).toBe(200)
    expect((await get(`/vocabulary/${id}`)).body.data.questionIds).toEqual([second])
    expect((await unlink(id, first)).status).toBe(404)
    expect((await get(`/vocabulary/${missing}`)).status).toBe(404)
  })

  it('[AC14] counts the words of each asked question, zero included, in the asked order', async () => {
    const [first, second] = [await newQuestion(), await newQuestion('Describe a person')]
    await idOf({ questionIds: [first] })
    await idOf({ text: 'calm', questionIds: [first] })

    expect((await get(`/vocabulary/counts?questionIds=${second},${first}`)).body.data).toEqual([
      { questionId: second, count: 0 },
      { questionId: first, count: 2 }
    ])
    expect((await get('/vocabulary/counts?questionIds=abc')).status).toBe(422)
    expect((await get(`/vocabulary/counts?questionIds=${Array(101).fill(missing)}`)).status).toBe(422)
  })

  it('[AC15] lists the questions of a word with search, part, status and pages', async () => {
    const [place, person] = [await newQuestion(), await newQuestion('Describe a person')]
    await newQuestion('Describe an unrelated thing')
    const id = await idOf({ questionIds: [place, person] })
    await Part2Question.updateOne({ _id: person }, { status: 'INACTIVE' })
    const listed = async (query = '') =>
      (await get(`/vocabulary/${id}/questions?${query}`)).body.data.map((item: { id: string }) => item.id)

    expect((await listed()).sort()).toEqual([place, person].sort())
    expect(await listed('search=person')).toEqual([person])
    expect(await listed('status=ACTIVE')).toEqual([place])
    expect(await listed('part=1')).toEqual([])
    expect((await get(`/vocabulary/${id}/questions?limit=1`)).body.meta.total).toBe(2)
    expect((await get(`/vocabulary/${await idOf({ text: 'calm' })}/questions`)).body.data).toEqual([])
    expect((await get(`/vocabulary/${missing}/questions`)).status).toBe(404)

    const wordsOnly = { Authorization: `Bearer ${accessTokenFor(['VOCABULARY:VIEW'])}` }
    expect(
      (
        await request(app)
          .get(url(`/vocabulary/${id}/questions`))
          .set(wordsOnly)
      ).status
    ).toBe(403)
  })

  it('[AC18, AC19] imports words, reusing the existing ones without overwriting them', async () => {
    const questionId = await newQuestion()
    const linked = await idOf({ questionIds: [questionId] })
    const unlinked = await idOf({ text: 'calm' })

    const res = await importWords(questionId, [
      word({ meaningVi: 'khác' }),
      word({ text: ' CALM ', meaningVi: 'khác' }),
      word({ text: 'vivid', cefr: 'B1' })
    ])

    expect(res.status).toBe(201)
    expect(res.body.data).toEqual({ created: 1, linked: 2, skipped: 1 })
    expect((await get(`/vocabulary/${linked}`)).body.data.meaning).toBe('nhộn nhịp')
    expect((await get(`/vocabulary/${unlinked}`)).body.data).toMatchObject({
      meaning: 'nhộn nhịp',
      questionIds: [questionId]
    })
    const created = await Vocabulary.findOne({ text: 'vivid' }).lean<{ level: string; status: string }>()
    expect(created).toMatchObject({ level: 'INTERMEDIATE', status: 'ACTIVE' })
  })

  it('[AC18] imports into the bank without a question and leaves existing words alone', async () => {
    const existing = await idOf()

    const res = await request(app)
      .post(url('/vocabulary/import'))
      .set(asAdmin)
      .send({ words: [word({ meaningVi: 'khác' }), word({ text: 'vivid' })] })

    expect(res.body.data).toEqual({ created: 1, linked: 0, skipped: 1 })
    expect((await get(`/vocabulary/${existing}`)).body.data.meaning).toBe('nhộn nhịp')
    expect(await QuestionVocabulary.countDocuments()).toBe(0)
  })

  it('[AC19] writes nothing on a refused import', async () => {
    const questionId = await newQuestion()
    const repeated = await importWords(questionId, [word(), word({ text: 'BUSTLING' })])

    expect(repeated.status).toBe(422)
    expect(JSON.stringify(repeated.body.errors)).toContain('words.1.text')
    expect((await importWords(missing, [word()])).status).toBe(404)
    expect((await importWords(questionId, [])).status).toBe(422)
    expect((await importWords(questionId, Array(101).fill(word()))).status).toBe(422)
    expect(await Vocabulary.countDocuments()).toBe(0)
  })

  it('the detail and the questions of a word need VOCABULARY:VIEW, not the list', async () => {
    const id = await idOf()
    const listOnly = { Authorization: `Bearer ${accessTokenFor(['VOCABULARY:LIST', 'QUESTION:LIST'])}` }
    const viewer = { Authorization: `Bearer ${accessTokenFor(['VOCABULARY:VIEW', 'QUESTION:LIST'])}` }

    expect(
      (
        await request(app)
          .get(url(`/vocabulary/${id}`))
          .set(listOnly)
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(url(`/vocabulary/${id}/questions`))
          .set(listOnly)
      ).status
    ).toBe(403)
    expect(
      (
        await request(app)
          .get(url(`/vocabulary/${id}`))
          .set(viewer)
      ).status
    ).toBe(200)
    expect(
      (
        await request(app)
          .get(url(`/vocabulary/${id}/questions`))
          .set(viewer)
      ).status
    ).toBe(200)
  })
})
