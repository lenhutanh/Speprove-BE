import request from 'supertest'
import { container } from 'tsyringe'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { ForecastService } from '~/modules/content/forecast/forecast.service'
import { importForecastSchema } from '~/modules/content/forecast/forecast.validation'
import { Question } from '~/modules/content/question/question.model'
import { QuestionService } from '~/modules/content/question/question.service'
import { Topic } from '~/modules/content/topic/topic.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const asAdmin = {
  Authorization: `Bearer ${accessTokenFor([
    'TOPIC:CREATE',
    'TOPIC:UPDATE',
    'QUESTION:CREATE',
    'QUESTION:UPDATE',
    'QUESTION:LIST'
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

  const get = (path: string) => request(app).get(`/api/v1${path}`).set(asAdmin)
  const post = (path: string, body: object) => request(app).post(`/api/v1${path}`).set(asAdmin).send(body)
  const put = (path: string, body: object) => request(app).put(`/api/v1${path}`).set(asAdmin).send(body)
  const idOf = (res: request.Response) => res.body.data.id as string
  const newTopic = async (name = 'Music') => idOf(await post('/topic', { name }))
  const newCueCard = async (content = 'Describe a place') =>
    idOf(await post('/question', { part: 2, content, category: 'PLACE' }))
  const newPart1 = (topicId: string, content = 'Do you like music?') => post('/question', { part: 1, content, topicId })

  it('[AC1] creates a question as ACTIVE, without soft delete fields', async () => {
    const topicId = await newTopic()
    const question = await newPart1(topicId)

    expect(question.status).toBe(201)
    expect(question.body.data.status).toBe('ACTIVE')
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
      isDefault: false,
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
      status: 'ACTIVE'
    })
    expect((await put(`/question/${id}`, { topicId: 'a'.repeat(24) })).status).toBe(422)
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    expect((await put(`/question/${part1}`, { category: 'EVENT' })).status).toBe(400)
    await newPart1(topicId, 'Do you sing?')
    expect((await put(`/question/${part1}`, { content: 'Do you sing?' })).status).toBe(409)
    expect((await put(`/question/${part1}`, { content: 'Do you like music?' })).status).toBe(200)
  })

  it('[AC9] lists questions by part, topic, cue card, category, status and content', async () => {
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const card = await newCueCard()
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: card }))
    await put(`/question/${part1}/status`, { status: 'INACTIVE' })
    const ids = async (query: string) =>
      (await get(`/question?${query}`)).body.data.map((question: { id: string }) => question.id)

    expect(await ids(`topicId=${topicId}`)).toEqual([part1])
    expect(await ids(`parentId=${card}`)).toEqual([part3])
    expect(await ids('category=PLACE')).toEqual([card])
    expect(await ids('status=INACTIVE')).toEqual([part1])
    expect(await ids('part=3&search=travel')).toEqual([part3])
    expect((await get('/question')).body.meta.total).toBe(3)
  })

  it('[AC2, AC3] offers a question only when it and its topic or cue card are ACTIVE', async () => {
    const questions = container.resolve(QuestionService)
    const topicId = await newTopic()
    const part1 = idOf(await newPart1(topicId))
    const card = await newCueCard()
    const part3 = idOf(await post('/question', { part: 3, content: 'Why do people travel?', parentId: card }))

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

  it('[AC17] asks for a login and then the permission on every admin route of question', async () => {
    const id = 'a'.repeat(24)
    const routes: ['get' | 'post' | 'put', string][] = [
      ['get', '/question'],
      ['post', '/question'],
      ['put', `/question/${id}`],
      ['put', `/question/${id}/status`]
    ]
    const nobody = { Authorization: `Bearer ${accessTokenFor([])}` }

    for (const [method, path] of routes) {
      expect((await request(app)[method](`/api/v1${path}`)).status, path).toBe(401)
      const refused = await request(app)[method](`/api/v1${path}`).set(nobody)
      expect([refused.status, refused.body.errorCode], path).toEqual([403, 'PERM_001'])
    }
  })
})
