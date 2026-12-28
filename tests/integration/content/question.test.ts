import mongoose from 'mongoose'
import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { RateLimiterService } from '~/core/rate-limiter/rate-limiter.service'
import { createApp } from '~/main/app'
import { ForecastService } from '~/modules/content/forecast/forecast.service'
import { importForecastSchema } from '~/modules/content/forecast/forecast.validation'
import { Question } from '~/modules/content/question/question.model'
import { QuestionService } from '~/modules/content/question/question.service'
import { Topic } from '~/modules/content/topic/topic.model'
import { addTheme, addTopic, createForecast } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const asAdmin = {
  Authorization: `Bearer ${accessTokenFor([
    'TOPIC:CREATE',
    'TOPIC:UPDATE',
    'QUESTION:CREATE',
    'QUESTION:UPDATE',
    'QUESTION:LIST',
    'QUESTION:VIEW',
    'QUESTION:DELETE'
  ])}`
}
const tooLong = (max: number) => 'a'.repeat(max + 1)

describe('question', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp({ readinessChecks: {} })
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  const del = (path: string) => request(app).delete(`/api/v1${path}`).set(asAdmin)
  const get = (path: string) => request(app).get(`/api/v1${path}`).set(asAdmin)
  const post = (path: string, body: object) => request(app).post(`/api/v1${path}`).set(asAdmin).send(body)
  const put = (path: string, body: object) => request(app).put(`/api/v1${path}`).set(asAdmin).send(body)
  const idOf = (res: request.Response) => res.body.data.id as string
  const newTopic = async (name = 'Music') => {
    const id = idOf(await post('/topic', { name }))
    await put(`/topic/${id}/status`, { status: 'ACTIVE' })
    return id
  }
  const activate = (id: string) => put(`/question/${id}/status`, { status: 'ACTIVE' })
  const newCueCard = async (content = 'Describe a place') =>
    idOf(await post('/question', { part: 2, content, category: 'PLACE' }))
  const newPart1 = (topicId: string, content = 'Do you like music?') => post('/question', { part: 1, content, topicId })

  it('[AC1] creates a question as a DRAFT, without soft delete fields', async () => {
    const topicId = await newTopic()
    const question = await newPart1(topicId)

    expect(question.status).toBe(201)
    expect(question.body.data.status).toBe('DRAFT')
    expect(await Question.findOne().lean()).not.toHaveProperty('deletedAt')
  })

  it('[AC18] refuses a question text or bullet list longer than its limit', async () => {
    const part2 = { part: 2, content: 'Describe a place', category: 'PLACE' }

    expect((await post('/question', { ...part2, content: tooLong(1000) })).status).toBe(422)
    expect((await post('/question', { ...part2, bulletPoints: [tooLong(300)] })).status).toBe(422)
    expect((await post('/question', { ...part2, bulletPoints: Array(11).fill('where it is') })).status).toBe(422)
    expect(await Question.countDocuments()).toBe(0)
  })

  it('[AC18] bounds the forecast import like the bank, so it cannot fail halfway', () => {
    const card = { cueCard: 'Describe a place', category: 'PLACE' }
    const bodies = [
      { part1: [{ topicName: tooLong(150), questions: [] }] },
      { part1: [{ topicName: 'Music', questions: [tooLong(1000)] }] },
      { part23: [{ ...card, bullets: [''] }] },
      { part23: [{ ...card, part3Questions: [tooLong(1000)] }] }
    ]

    for (const body of bodies) {
      expect(importForecastSchema.safeParse({ body: { quarter: 1, year: 2026, ...body } }).success).toBe(false)
    }
  })

  it('[AC10] imports a forecast with ACTIVE entries and reuses them on a second import', async () => {
    const forecasts = container.resolve(ForecastService)
    const file = {
      quarter: 1,
      year: 2026,
      part1: [{ topicName: 'Music', questions: ['Do you like music?'] }],
      part23: [
        { cueCard: 'Describe a place', category: 'PLACE', bullets: ['where it is'], part3Questions: ['Why travel?'] }
      ]
    }

    await forecasts.importForecast(file)
    await forecasts.importForecast(file)

    expect(await Question.countDocuments()).toBe(3)
    expect(await Question.countDocuments({ status: 'ACTIVE' })).toBe(3)
    expect(await Topic.countDocuments({ status: 'ACTIVE' })).toBe(1)
  })

  it('[AC6] refuses a topic or cue card that is not there', async () => {
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const missing = 'a'.repeat(24)

    expect((await newPart1(missing, 'Do you sing?')).status).toBe(400)
    expect((await post('/question', { part: 3, content: 'Why?', parentId: missing })).status).toBe(400)
    expect((await post('/question', { part: 3, content: 'Why?', parentId: part1 })).status).toBe(400)
  })

  it('[AC7] keeps one question per content and scope, also for two requests at once', async () => {
    const topicId = await newTopic()
    const otherTopic = await newTopic('Travel')
    expect((await newPart1(topicId)).status).toBe(201)

    const again = await newPart1(topicId, '  do YOU   like music? ')
    expect(again.status).toBe(409)
    expect((await newPart1(otherTopic)).status).toBe(201)

    const both = await Promise.all([newPart1(topicId, 'Do you sing?'), newPart1(topicId, 'Do you sing?')])
    expect(both.map((res) => res.status).sort()).toEqual([201, 409])
  })

  it('[AC8] changes content, category and bullet points, and no other field', async () => {
    const id = await newCueCard()

    const changed = await put(`/question/${id}`, {
      content: 'Describe a  quiet place',
      category: 'EVENT',
      bulletPoints: ['where it is'],
      part: 1,
      status: 'INACTIVE'
    })

    expect(changed.body.data).toMatchObject({
      part: 2,
      content: 'Describe a quiet place',
      category: 'EVENT',
      bulletPoints: ['where it is'],
      status: 'DRAFT'
    })
    expect((await put(`/question/${id}`, { status: 'ACTIVE' })).status).toBe(422)
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    expect((await put(`/question/${part1}`, { category: 'EVENT' })).status).toBe(400)
    await newPart1(topicId, 'Do you sing?')
    expect((await put(`/question/${part1}`, { content: 'Do you sing?' })).status).toBe(409)
    expect((await put(`/question/${part1}`, { content: 'Do you like music?' })).status).toBe(200)
  })

  describe('move to another topic or cue card', () => {
    it('moves a Part 1 question to another topic and a Part 3 question to another cue card', async () => {
      const [music, travel] = [await newTopic(), await newTopic('Travel')]
      const [place, person] = [await newCueCard(), await newCueCard('Describe a person')]
      const part1 = idOf(await newPart1(music))
      const part3 = idOf(await post('/question', { part: 3, content: 'Why?', parentId: place }))

      const movedPart1 = await put(`/question/${part1}`, { topicId: travel })
      const movedPart3 = await put(`/question/${part3}`, { parentId: person, content: 'Why not?' })

      expect(movedPart1.body.data).toMatchObject({ topicId: travel, content: 'Do you like music?' })
      expect(movedPart3.body.data).toMatchObject({ parentId: person, content: 'Why not?' })
      expect((await get(`/question?part=3&parentId=${person}`)).body.data).toHaveLength(1)
      expect((await get(`/question?part=3&parentId=${place}`)).body.data).toHaveLength(0)
    })

    it('refuses a target of the wrong kind, a missing one, and one that has the same text', async () => {
      const [music, travel] = [await newTopic(), await newTopic('Travel')]
      const card = await newCueCard()
      const part1 = idOf(await newPart1(music))
      await newPart1(travel)

      const statuses = [
        await put(`/question/${part1}`, { parentId: card }),
        await put(`/question/${card}`, { topicId: music }),
        await put(`/question/${part1}`, { topicId: 'a'.repeat(24) }),
        await put(`/question/${part1}`, { topicId: travel }),
        await put(`/question/${part1}`, { topicId: music })
      ].map((res) => res.status)

      expect(statuses).toEqual([400, 400, 400, 409, 200])
    })

    it('refuses a question that is in a forecast, and still changes its text', async () => {
      const travel = await newTopic('Travel')
      const { id: forecastId } = await createForecast()
      const { questions } = await addTopic(forecastId, { questions: 1 })

      const moved = await put(`/question/${questions[0].questionId}`, { topicId: travel })
      const edited = await put(`/question/${questions[0].questionId}`, { content: 'Do you like it?' })

      expect([moved.status, edited.status]).toEqual([400, 200])
    })
  })

  it('[AC9] lists questions by part, topic, cue card, category, status and content', async () => {
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const card = await newCueCard()
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: card }))
    await activate(part1)
    await put(`/question/${part1}/status`, { status: 'INACTIVE' })
    const ids = async (query: string) =>
      (await get(`/question?${query}`)).body.data.map((question: { id: string }) => question.id)

    expect(await ids(`topicId=${topicId}`)).toEqual([part1])
    expect(await ids(`parentId=${card}`)).toEqual([part3])
    expect(await ids('category=PLACE')).toEqual([card])
    expect(await ids('status=INACTIVE')).toEqual([part1])
    expect((await ids('status=DRAFT')).sort()).toEqual([card, part3].sort())
    expect(await ids('part=3&search=travel')).toEqual([part3])
    expect((await get('/question')).body.meta.total).toBe(3)
  })

  describe('[learning-path-v2 AC1, AC2] theme of a cue card', () => {
    const card = { part: 2, content: 'Describe a place', category: 'PLACE' }

    it('is empty unless it is sent, can be changed and removed, and only a cue card has it', async () => {
      const travel = await addTheme('travel', { name: 'Du lịch' })
      const created = await post('/question', { ...card, themeId: travel.id })
      expect(created.body.data.theme).toEqual({ id: travel.id, name: 'Du lịch' })
      expect((await post('/question', { ...card, content: 'Describe a person' })).body.data.theme).toBeNull()

      const path = `/question/${idOf(created)}`
      expect((await put(path, { category: 'EVENT' })).body.data.theme.id).toBe(travel.id)
      expect((await put(`${path}/status`, { status: 'ACTIVE' })).body.data.theme.id).toBe(travel.id)
      expect((await get(path)).body.data.theme.id).toBe(travel.id)
      expect((await put(path, { themeId: null })).body.data.theme).toBeNull()
      expect((await put(path, { themeId: travel.id })).body.data.theme.id).toBe(travel.id)

      const part1 = await newPart1(await newTopic())
      expect(part1.body.data).not.toHaveProperty('theme')
      expect((await put(`/question/${idOf(part1)}`, { themeId: travel.id })).status).toBe(400)
    })

    it('has to exist', async () => {
      const id = await newCueCard()

      expect((await post('/question', { ...card, content: 'New one', themeId: 'a'.repeat(24) })).status).toBe(400)
      expect((await put(`/question/${id}`, { themeId: 'a'.repeat(24) })).status).toBe(400)
      expect(await Question.countDocuments()).toBe(1)
    })

    it('filters the list by cue card, and "none" does not give the questions of the other parts', async () => {
      const travel = await addTheme('travel')
      await newPart1(await newTopic())
      const themed = idOf(await post('/question', { ...card, themeId: travel.id, difficulty: 'HARD' }))
      const old = await newCueCard('Describe an old thing')
      await Question.collection.updateOne({ _id: new mongoose.Types.ObjectId(old) }, { $unset: { themeId: '' } })
      const ids = async (query: string) =>
        (await get(`/question?${query}`)).body.data.map((question: { id: string }) => question.id)

      expect(await ids(`themeId=${travel.id}`)).toEqual([themed])
      expect(await ids('themeId=none')).toEqual([old])
      expect(await ids(`themeId=${travel.id}&difficulty=HARD&part=2`)).toEqual([themed])
      expect(await ids(`themeId=${travel.id}&difficulty=EASY`)).toEqual([])
      expect((await get('/question?themeId=nope')).status).toBe(422)
    })

    it('goes by its slug to each new cue card of an import and not to the ones it reuses', async () => {
      const travel = await addTheme('travel')
      await newCueCard('Describe a place')
      const send = (theme: string) =>
        post('/question/import', {
          part: 2,
          cueCards: [
            { content: 'Describe a place', category: 'PLACE', theme },
            { content: 'Describe a person', category: 'PERSON', theme },
            { content: 'Describe an event', category: 'EVENT' }
          ]
        })

      expect((await send('nope')).status).toBe(422)
      expect(await Question.countDocuments()).toBe(1)
      expect((await send('travel')).body.data).toEqual({ created: 2, reused: 1 })
      const stored = await Question.find().sort({ content: 1 }).lean<{ content: string; themeId: unknown }[]>()
      expect(stored.map((question) => [question.content, question.themeId && String(question.themeId)])).toEqual([
        ['Describe a person', travel.id],
        ['Describe a place', null],
        ['Describe an event', null]
      ])
    })
  })

  describe('[learning-path AC27, AC28] difficulty of a cue card', () => {
    const card = { part: 2, content: 'Describe a place', category: 'PLACE' }

    it('is MEDIUM unless it is sent, can be changed, and only a cue card has it', async () => {
      const created = await post('/question', { ...card, difficulty: 'HARD' })
      expect(created.body.data.difficulty).toBe('HARD')
      expect((await post('/question', { ...card, content: 'Describe a person' })).body.data.difficulty).toBe('MEDIUM')
      expect((await post('/question', { ...card, difficulty: 'NOPE' })).status).toBe(422)

      const path = `/question/${idOf(created)}`
      expect((await put(path, { category: 'EVENT' })).body.data.difficulty).toBe('HARD')
      expect((await put(path, { difficulty: 'EASY' })).body.data.difficulty).toBe('EASY')
      expect((await get(path)).body.data.difficulty).toBe('EASY')

      const part1 = await newPart1(await newTopic())
      expect(part1.body.data).not.toHaveProperty('difficulty')
      expect((await put(`/question/${idOf(part1)}`, { difficulty: 'EASY' })).status).toBe(400)
    })

    it('goes to each new cue card of an import and not to the ones it reuses', async () => {
      await post('/question', { ...card, difficulty: 'EASY' })

      const res = await post('/question/import', {
        part: 2,
        cueCards: [
          { content: 'Describe a place', category: 'PLACE', difficulty: 'HARD' },
          { content: 'Describe a person', category: 'PERSON', difficulty: 'HARD' },
          { content: 'Describe an event', category: 'EVENT' }
        ]
      })

      expect(res.body.data).toEqual({ created: 2, reused: 1 })
      const stored = await Question.find().sort({ content: 1 }).lean<{ content: string; difficulty: string }[]>()
      expect(stored.map((question) => [question.content, question.difficulty])).toEqual([
        ['Describe a person', 'HARD'],
        ['Describe a place', 'EASY'],
        ['Describe an event', 'MEDIUM']
      ])
    })

    it('filters the list by cue card, and one stored without it counts as MEDIUM', async () => {
      await newPart1(await newTopic())
      const hard = idOf(await post('/question', { ...card, difficulty: 'HARD' }))
      const old = await newCueCard('Describe an old thing')
      await Question.collection.updateOne({ _id: new mongoose.Types.ObjectId(old) }, { $unset: { difficulty: '' } })
      const ids = async (query: string) =>
        (await get(`/question?${query}`)).body.data.map((question: { id: string }) => question.id)

      expect(await ids('difficulty=HARD')).toEqual([hard])
      expect(await ids('difficulty=MEDIUM')).toEqual([old])
      expect(await ids('difficulty=EASY')).toEqual([])
      expect((await get(`/question/${old}`)).body.data.difficulty).toBe('MEDIUM')
      expect((await get('/question?difficulty=NOPE')).status).toBe(422)
    })

    it('[AC29] is not in the summary other modules show to a learner', async () => {
      const id = idOf(await post('/question', { ...card, difficulty: 'HARD' }))
      await activate(id)

      expect(await container.resolve(QuestionService).getSummary(id)).not.toHaveProperty('difficulty')
    })
  })

  it('[AC2, AC3] offers a question only when it and its topic or cue card are ACTIVE', async () => {
    const questions = container.resolve(QuestionService)
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const card = await newCueCard()
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: card }))

    for (const id of [part1, card, part3]) {
      await expect(questions.getSummary(id)).rejects.toMatchObject({ statusCode: 404 })
    }
    for (const id of [part1, card, part3]) await activate(id)

    expect(await questions.getSummary(part1)).toMatchObject({ topicName: 'Music', parentContent: null })
    expect(await questions.getSummary(card)).toMatchObject({ category: 'PLACE', bulletPoints: [] })
    expect(await questions.getSummary(part3)).toMatchObject({ topicName: null, parentContent: 'Describe a place' })

    await put(`/topic/${topicId}/status`, { status: 'INACTIVE' })
    await put(`/question/${card}/status`, { status: 'INACTIVE' })

    for (const id of [part1, card, part3]) {
      await expect(questions.getSummary(id)).rejects.toMatchObject({ statusCode: 404 })
    }
    expect(await Question.countDocuments()).toBe(3)
  })

  it('[practice-assessment AC4] returns the summaries in the order of the ids, with the topic and parent ids, in one call', async () => {
    const questions = container.resolve(QuestionService)
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const card = await newCueCard()
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: card }))
    for (const id of [part1, card, part3]) await activate(id)

    const summaries = await questions.getSummaries([part3, part1, card])

    expect(summaries.map((summary) => summary.id)).toEqual([part3, part1, card])
    expect(summaries[0]).toMatchObject({ topicId: null, parentId: card, parentContent: 'Describe a place' })
    expect(summaries[1]).toMatchObject({ topicId, topicName: 'Music', parentId: null })
    expect(await questions.getSummaries([])).toEqual([])
  })

  it('[practice-assessment AC4] fails the whole call when one question is hidden or missing', async () => {
    const questions = container.resolve(QuestionService)
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const other = idOf(await newPart1(topicId, 'Do you play an instrument?'))
    await activate(part1)
    await activate(other)
    await put(`/question/${other}/status`, { status: 'INACTIVE' })

    await expect(questions.getSummaries([part1, other])).rejects.toMatchObject({ statusCode: 404 })
    await expect(questions.getSummaries([part1, '64b000000000000000000009'])).rejects.toMatchObject({
      statusCode: 404
    })
    await expect(questions.getSummaries([part1])).resolves.toHaveLength(1)
    expect(await questions.findHiddenIds([part1, other])).toEqual([other])
  })

  it('[admin-bank AC21] names the topic of a Part 1 and the cue card of a Part 3 in the list', async () => {
    const music = await newTopic('Music')
    const travel = await newTopic('Travel')
    const card = await newCueCard('Describe a place')
    await newPart1(music, 'Do you like music?')
    await newPart1(travel, 'Do you travel?')
    await post('/question', { part: 3, content: 'Why do people travel?', parentId: card })

    const part1 = (await get('/question?part=1&limit=100')).body.data as { topicName?: string; content: string }[]
    const part2 = (await get('/question?part=2')).body.data as { topicName?: string; parentContent?: string }[]
    const part3 = (await get('/question?part=3')).body.data as { topicName?: string; parentContent?: string }[]

    expect(part1.map((q) => q.topicName).sort()).toEqual(['Music', 'Travel'])
    expect(part2[0]).not.toHaveProperty('topicName')
    expect(part2[0]).not.toHaveProperty('parentContent')
    expect(part3[0]).toMatchObject({ parentContent: 'Describe a place' })
    expect(part3[0]).not.toHaveProperty('topicName')
  })

  it('[admin-bank AC21] names every row of a mixed page, a turned-off topic included', async () => {
    const music = await newTopic('Music')
    await newPart1(music, 'Do you like music?')
    const card = await newCueCard('Describe a place')
    await post('/question', { part: 3, content: 'Why travel?', parentId: card })
    await put(`/topic/${music}/status`, { status: 'INACTIVE' })

    const all = (await get('/question?limit=100')).body.data as { part: number; topicName?: string }[]

    expect(all).toHaveLength(3)
    expect(all.find((q) => q.part === 1)?.topicName).toBe('Music')
  })

  it('[admin-bank AC32] reads a list page with the same number of queries for 2 rows and for 30', async () => {
    const card = await newCueCard('Describe a place')
    const countQueries = async () => {
      let queries = 0
      mongoose.set('debug', () => {
        queries += 1
      })
      await get('/question?limit=100')
      mongoose.set('debug', false)
      return queries
    }
    const topic = await newTopic('Music')
    await newPart1(topic, 'Q0')
    await post('/question', { part: 3, content: 'Why?', parentId: card })
    const few = await countQueries()

    for (let i = 1; i < 15; i++) {
      await newPart1(await newTopic(`Topic ${i}`), `Question ${i}`)
      await post('/question', { part: 3, content: `Part 3 ${i}`, parentId: card })
    }

    expect(await countQueries()).toBe(few)
  })

  describe('[admin-bank AC17-AC19] import into an open parent', () => {
    const importInto = (body: object, headers: Record<string, string> = asAdmin) =>
      request(app).post('/api/v1/question/import').set(headers).send(body)

    it('creates the new Part 1 questions of a topic and reuses the ones it has', async () => {
      const topicId = await newTopic()
      await activate(idOf(await newPart1(topicId, 'Do you like music?')))

      const res = await importInto({
        part: 1,
        topicId,
        contents: ['do you like music?', 'Do you sing?', '  Do you dance?  ']
      })

      expect(res.status).toBe(201)
      expect(res.body.data).toEqual({ created: 2, reused: 1 })
      const stored = await Question.find({ part: 1 }).lean()
      expect(stored.map((q) => q.content).sort()).toEqual(['Do you dance?', 'Do you like music?', 'Do you sing?'])
      expect(stored.filter((q) => q.status === 'DRAFT')).toHaveLength(2)
      expect(stored.every((q) => String(q.topicId) === topicId)).toBe(true)
    })

    it('creates Part 3 questions under the cue card that is open', async () => {
      const card = await newCueCard()

      const res = await importInto({ part: 3, parentId: card, contents: ['Why do people travel?', 'Is it costly?'] })

      expect(res.body.data).toEqual({ created: 2, reused: 0 })
      expect(await Question.countDocuments({ part: 3, parentId: card })).toBe(2)
    })

    it('creates cue cards as drafts with their category and bullets, and reuses one that exists', async () => {
      await newCueCard('Describe a place')

      const res = await importInto({
        part: 2,
        cueCards: [
          { content: 'describe a  place', category: 'EVENT' },
          { content: 'Describe a person', category: 'PERSON', bulletPoints: ['who they are', 'why you like them'] }
        ]
      })

      expect([res.status, res.body.data]).toEqual([201, { created: 1, reused: 1 }])
      const person = await Question.findOne({ content: 'Describe a person' }).lean()
      expect(person).toMatchObject({ part: 2, status: 'DRAFT', category: 'PERSON' })
      expect(person?.bulletPoints).toEqual(['who they are', 'why you like them'])
      expect((await Question.findOne({ content: 'Describe a place' }).lean())?.category).toBe('PLACE')
    })

    it('refuses a bad cue card list and writes nothing', async () => {
      const card = { content: 'Describe a place', category: 'PLACE' }
      const bodies = [
        { part: 2, cueCards: [] },
        { part: 2, cueCards: [{ content: 'Describe a place' }] },
        { part: 2, cueCards: [{ ...card, category: 'NOPE' }] },
        { part: 2, cueCards: [{ ...card, bulletPoints: Array(11).fill('where') }] },
        { part: 2, cueCards: [card, { ...card, content: ' DESCRIBE a place ' }] },
        { part: 2, cueCards: Array.from({ length: 101 }, (_, i) => ({ ...card, content: `Describe ${i}` })) }
      ]

      for (const body of bodies) expect((await importInto(body)).status).toBe(422)
      expect(await Question.countDocuments()).toBe(0)
    })

    it('keeps the same text in another topic as a separate question', async () => {
      const music = await newTopic('Music')
      const travel = await newTopic('Travel')
      await newPart1(music, 'Do you like it?')

      const res = await importInto({ part: 1, topicId: travel, contents: ['Do you like it?'] })

      expect(res.body.data).toEqual({ created: 1, reused: 0 })
    })

    it('keeps the status and the fields of a question it reuses', async () => {
      const topicId = await newTopic()
      const id = idOf(await newPart1(topicId, 'Do you like music?'))
      await activate(id)
      await put(`/question/${id}/status`, { status: 'INACTIVE' })

      const res = await importInto({ part: 1, topicId, contents: ['Do you like music?'] })

      expect(res.body.data).toEqual({ created: 0, reused: 1 })
      expect((await Question.findById(id).lean())?.status).toBe('INACTIVE')
    })

    it('writes nothing and names the item when a text is repeated', async () => {
      const topicId = await newTopic()

      const res = await importInto({
        part: 1,
        topicId,
        contents: ['Do you sing?', 'A different one?', ' do you SING? ']
      })

      expect(res.status).toBe(422)
      expect(JSON.stringify(res.body)).toContain('2')
      expect(await Question.countDocuments()).toBe(0)
    })

    it('refuses an empty list, a list over the maximum, a text over its bound and a bad id', async () => {
      const topicId = await newTopic()
      const contents = (count: number) => Array.from({ length: count }, (_, i) => `Question ${i}`)

      expect((await importInto({ part: 1, topicId, contents: [] })).status).toBe(422)
      expect((await importInto({ part: 1, topicId, contents: contents(101) })).status).toBe(422)
      expect((await importInto({ part: 1, topicId, contents: [tooLong(1000)] })).status).toBe(422)
      expect((await importInto({ part: 1, topicId: 'nope', contents: ['Ok?'] })).status).toBe(422)
      expect((await importInto({ part: 2, topicId, contents: ['Ok?'] })).status).toBe(422)
      expect(await Question.countDocuments()).toBe(0)
    })

    it('ignores fields it does not know, such as a status or a part sent per item', async () => {
      const topicId = await newTopic()

      const res = await importInto({ part: 1, topicId, contents: ['Do you sing?'], status: 'INACTIVE', createdBy: 'x' })

      expect(res.status).toBe(201)
      expect((await Question.findOne().lean())?.status).toBe('DRAFT')
    })

    it('answers 404 for a topic that is not there, and 422 for a parent that is not a cue card', async () => {
      const topicId = await newTopic()
      const part1 = idOf(await newPart1(topicId))
      const missing = 'a'.repeat(24)

      expect((await importInto({ part: 1, topicId: missing, contents: ['Ok?'] })).status).toBe(404)
      expect((await importInto({ part: 3, parentId: missing, contents: ['Ok?'] })).status).toBe(404)
      expect((await importInto({ part: 3, parentId: part1, contents: ['Ok?'] })).status).toBe(422)
      expect(await Question.countDocuments()).toBe(1)
    })

    it('accepts the largest valid body under the body limit of the app', async () => {
      const topicId = await newTopic()
      const contents = Array.from({ length: 100 }, (_, i) => `${i}`.padEnd(1000, 'x'))

      const res = await importInto({ part: 1, topicId, contents })

      expect(res.status).toBe(201)
      expect(res.body.data).toEqual({ created: 100, reused: 0 })
    })

    it('costs the same number of queries for 2 questions and for 80', async () => {
      const topicId = await newTopic()
      const countQueries = async (contents: string[]) => {
        let queries = 0
        mongoose.set('debug', () => {
          queries += 1
        })
        await importInto({ part: 1, topicId, contents })
        mongoose.set('debug', false)
        return queries
      }

      const few = await countQueries(['A1?', 'A2?'])
      const many = await countQueries(Array.from({ length: 80 }, (_, i) => `B${i}?`))

      expect(many).toBe(few)
    })

    it('is refused with 429 when the account sends too many imports', async () => {
      const topicId = await newTopic()
      const limiter = container.resolve(RateLimiterService)
      container.registerInstance(RateLimiterService, {
        isAllowedStrict: async () => ({ allowed: false, remaining: 0, retryAfter: 30 }),
        isAllowedFast: async () => ({ allowed: false, remaining: 0, retryAfter: 30 })
      } as never)

      const res = await importInto({ part: 1, topicId, contents: ['Do you sing?'] })
      container.registerInstance(RateLimiterService, limiter as never)

      expect(res.status).toBe(429)
      expect(await Question.countDocuments()).toBe(0)
    })

    it('needs a login and QUESTION:CREATE', async () => {
      const topicId = await newTopic()
      const body = { part: 1, topicId, contents: ['Do you sing?'] }
      const listOnly = { Authorization: `Bearer ${accessTokenFor(['QUESTION:LIST'])}` }

      expect((await request(app).post('/api/v1/question/import').send(body)).status).toBe(401)
      expect((await importInto(body, listOnly)).status).toBe(403)
      expect(await Question.countDocuments()).toBe(0)
    })

    it('does not change what the forecast import writes', async () => {
      const forecasts = container.resolve(ForecastService)
      await forecasts.importForecast({
        quarter: 1,
        year: 2026,
        part1: [{ topicName: 'Music', questions: ['Do you like music?'] }],
        part23: []
      })

      expect(await Question.countDocuments({ part: 1 })).toBe(1)
    })
  })

  it('[AC38] moves a question from draft to active and to paused, and never back to a draft', async () => {
    const id = idOf(await newPart1(await newTopic()))
    const path = `/question/${id}/status`

    expect((await put(path, { status: 'DRAFT' })).status).toBe(422)
    expect((await put(path, { status: 'INACTIVE' })).status).toBe(400)
    expect((await Question.findById(id).lean())?.status).toBe('DRAFT')
    expect((await put(path, { status: 'ACTIVE' })).body.data.status).toBe('ACTIVE')
    expect((await put(path, { status: 'INACTIVE' })).body.data.status).toBe('INACTIVE')
    expect((await put(path, { status: 'ACTIVE' })).body.data.status).toBe('ACTIVE')
  })

  it('[AC40] deletes a draft question only, and a cue card only when it has no Part 3', async () => {
    const part1 = idOf(await newPart1(await newTopic()))
    const card = await newCueCard()
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: card }))

    const blocked = await del(`/question/${card}`)
    expect(blocked.body.errorCode).toBe('RES_003')
    expect((await del(`/question/${part3}`)).status).toBe(200)
    expect((await del(`/question/${card}`)).status).toBe(200)
    await activate(part1)
    const refused = await del(`/question/${part1}`)
    expect([refused.status, refused.body.errorCode]).toEqual([409, 'RES_003'])
    expect((await del(`/question/${'a'.repeat(24)}`)).status).toBe(404)
    expect(await Question.countDocuments()).toBe(1)
  })

  it('[AC40] refuses a Part 1 question under a draft topic, one by one and by import', async () => {
    const draft = idOf(await post('/topic', { name: 'Draft topic' }))

    expect((await newPart1(draft)).status).toBe(400)
    expect((await post('/question/import', { part: 1, topicId: draft, contents: ['Ok?'] })).status).toBe(422)
    expect(await Question.countDocuments()).toBe(0)
  })

  it('[AC41] refuses to link a draft question or topic to a forecast, and a forecast import refuses them', async () => {
    const forecasts = container.resolve(ForecastService)
    await newCueCard('Describe a draft place')
    await post('/topic', { name: 'Draft topic' })

    const body = (part1: object[], part23: object[]) => ({ quarter: 1, year: 2026, part1, part23 })
    const card = { cueCard: 'Describe a draft place', category: 'PLACE', bullets: [], part3Questions: [] }
    await expect(forecasts.importForecast(body([], [card]) as never)).rejects.toMatchObject({ statusCode: 400 })
    await expect(
      forecasts.importForecast(body([{ topicName: 'Draft topic', questions: [] }], []) as never)
    ).rejects.toMatchObject({ statusCode: 400 })
  })

  it('[AC44] activates the drafts of one topic or one cue card, and only those', async () => {
    const topicId = await newTopic()
    const other = await newTopic('Travel')
    const card = await newCueCard()
    await post('/question/import', { part: 1, topicId, contents: ['Do you sing?', 'Do you dance?'] })
    await post('/question/import', { part: 1, topicId: other, contents: ['Do you travel?'] })
    await post('/question/import', { part: 3, parentId: card, contents: ['Why do people travel?'] })
    const paused = idOf(await newPart1(topicId, 'Do you play?'))
    await activate(paused)
    await put(`/question/${paused}/status`, { status: 'INACTIVE' })

    const done = await put('/question/activate-drafts', { part: 1, topicId })

    expect([done.status, done.body.data]).toEqual([200, { activated: 2 }])
    expect(await Question.countDocuments({ part: 1, status: 'DRAFT' })).toBe(1)
    expect((await Question.findById(paused).lean())?.status).toBe('INACTIVE')
    expect((await put('/question/activate-drafts', { part: 3, parentId: card })).body.data).toEqual({ activated: 1 })
    expect((await put('/question/activate-drafts', { part: 1, topicId })).body.data).toEqual({ activated: 0 })
    expect((await put('/question/activate-drafts', { part: 2, topicId })).status).toBe(422)
  })

  it('[AC39] does not play the audio of a draft question', async () => {
    const draft = await newCueCard()

    expect((await request(app).get(`/api/v1/question/${draft}/audio?voiceId=${'a'.repeat(24)}`)).status).toBe(404)
  })

  it('[AC35] reads one question with its topic name or cue card content', async () => {
    const topicId = await newTopic('Hometown')
    const part1 = idOf(await newPart1(topicId))
    const cueCard = await newCueCard('Describe a place')
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: cueCard }))

    const one = (await get(`/question/${part1}`)).body.data
    const three = (await get(`/question/${part3}`)).body.data

    expect([one.id, one.topicName, one.parentContent]).toEqual([part1, 'Hometown', undefined])
    expect([three.id, three.topicName, three.parentContent]).toEqual([part3, undefined, 'Describe a place'])
    expect((await get(`/question/${'a'.repeat(24)}`)).status).toBe(404)
    expect((await get('/question/not-an-id')).status).toBe(422)
  })

  it('[AC17] asks for a login and then the permission on every admin route of question', async () => {
    const id = 'a'.repeat(24)
    const routes: ['get' | 'post' | 'put' | 'delete', string][] = [
      ['get', '/question'],
      ['get', `/question/${id}`],
      ['post', '/question'],
      ['put', `/question/${id}`],
      ['delete', `/question/${id}`],
      ['put', '/question/activate-drafts'],
      ['put', `/question/${id}/status`]
    ]
    const nobody = { Authorization: `Bearer ${accessTokenFor([])}` }

    for (const [method, path] of routes) {
      expect((await request(app)[method](`/api/v1${path}`)).status, path).toBe(401)
      const refused = await request(app)[method](`/api/v1${path}`).set(nobody)
      expect([refused.status, refused.body.errorCode], path).toEqual([403, 'PERM_001'])
    }
  })

  it('the detail needs QUESTION:VIEW and the delete needs QUESTION:DELETE, not the list or the update', async () => {
    const id = idOf(await newPart1(await newTopic()))
    const all = [
      'TOPIC:CREATE',
      'TOPIC:UPDATE',
      'QUESTION:CREATE',
      'QUESTION:UPDATE',
      'QUESTION:LIST',
      'QUESTION:VIEW',
      'QUESTION:DELETE'
    ]
    const without = (code: string) => ({
      Authorization: `Bearer ${accessTokenFor(all.filter((c) => c !== code))}`
    })

    expect((await request(app).get(`/api/v1/question/${id}`).set(without('QUESTION:VIEW'))).status).toBe(403)
    expect((await request(app).delete(`/api/v1/question/${id}`).set(without('QUESTION:DELETE'))).status).toBe(403)
    expect(await Question.countDocuments()).toBe(1)
  })
})
