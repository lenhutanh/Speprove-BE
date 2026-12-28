import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { Topic } from '~/modules/content/topic/topic.model'
import { addTheme, addTopic, createForecast } from '../../support/content'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const asAdmin = {
  Authorization: `Bearer ${accessTokenFor(['TOPIC:CREATE', 'TOPIC:UPDATE', 'TOPIC:LIST', 'TOPIC:VIEW', 'TOPIC:DELETE'])}`
}
const tooLong = (max: number) => 'a'.repeat(max + 1)

describe('topic', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    await startMongo()
    app = createApp({ readinessChecks: {} })
  })
  afterAll(stopMongo)
  beforeEach(resetMongo)

  const get = (path: string) => request(app).get(`/api/v1${path}`).set(asAdmin)
  const del = (path: string) => request(app).delete(`/api/v1${path}`).set(asAdmin)
  const post = (path: string, body: object) => request(app).post(`/api/v1${path}`).set(asAdmin).send(body)
  const put = (path: string, body: object) => request(app).put(`/api/v1${path}`).set(asAdmin).send(body)
  const newTopic = async (name = 'Music') => (await post('/topic', { name })).body.data.id as string

  it('[AC47] imports topic names as drafts, reuses one that exists and keeps its status', async () => {
    const live = await newTopic('Hometown')
    await put(`/topic/${live}/status`, { status: 'ACTIVE' })

    const res = await post('/topic/import', { names: ['hometown', ' Music ', 'Travel'] })

    expect([res.status, res.body.data]).toEqual([201, { created: 2, reused: 1 }])
    const stored = await Topic.find().lean()
    expect(stored.map((topic) => [topic.slug, topic.status]).sort()).toEqual([
      ['hometown', 'ACTIVE'],
      ['music', 'DRAFT'],
      ['travel', 'DRAFT']
    ])
  })

  it('[AC47] refuses a bad topic list and writes nothing', async () => {
    const bodies = [
      { names: [] },
      { names: ['Music', ' MUSIC '] },
      { names: ['Music', tooLong(150)] },
      { names: [''] },
      { names: Array.from({ length: 101 }, (_, i) => `Topic ${i}`) },
      {}
    ]

    for (const body of bodies)
      expect((await post('/topic/import', body)).status, JSON.stringify(body).slice(0, 40)).toBe(422)
    expect(await Topic.countDocuments()).toBe(0)
  })

  it('[AC1] creates a topic as a DRAFT, without soft delete fields', async () => {
    const topic = await post('/topic', { name: 'Music' })

    expect(topic.status).toBe(201)
    expect(topic.body.data.status).toBe('DRAFT')
    expect(await Topic.findOne().lean()).not.toHaveProperty('deletedAt')
  })

  it('[AC37, AC38] takes ACTIVE or INACTIVE as a status and nothing else', async () => {
    const id = await newTopic()
    const path = `/topic/${id}/status`

    expect((await put(path, { status: 0 })).status).toBe(422)
    expect((await put(path, { status: 'DRAFT' })).status).toBe(422)
    expect((await put(path, { status: 'ACTIVE' })).status).toBe(200)
    expect((await put(path, { status: 'INACTIVE' })).status).toBe(200)
    expect((await Topic.findOne().lean<{ status: string }>())?.status).toBe('INACTIVE')
  })

  it('[AC38] keeps the status when it is sent again, and never goes back to a draft', async () => {
    const id = await newTopic()
    const path = `/topic/${id}/status`
    await put(path, { status: 'ACTIVE' })

    expect((await put(path, { status: 'ACTIVE' })).status).toBe(200)
    expect((await put(path, { status: 'INACTIVE' })).body.data.status).toBe('INACTIVE')
    expect((await put(path, { status: 'ACTIVE' })).body.data.status).toBe('ACTIVE')
    expect((await put(`/topic/${'a'.repeat(24)}/status`, { status: 'ACTIVE' })).status).toBe(404)
  })

  it('[AC40] deletes a draft only', async () => {
    const draft = await newTopic('Draft one')
    const live = await newTopic('Live one')
    await put(`/topic/${live}/status`, { status: 'ACTIVE' })

    expect((await del(`/topic/${draft}`)).status).toBe(200)
    expect(await Topic.countDocuments({ _id: draft })).toBe(0)
    expect((await del(`/topic/${draft}`)).status).toBe(404)
    const refused = await del(`/topic/${live}`)
    expect([refused.status, refused.body.errorCode]).toEqual([409, 'RES_003'])
    expect(await Topic.countDocuments({ _id: live })).toBe(1)
  })

  it('[AC18] refuses a topic name longer than its limit', async () => {
    expect((await post('/topic', { name: tooLong(150) })).status).toBe(422)
    expect(await Topic.countDocuments()).toBe(0)
  })

  it('[AC4] takes a new slug on rename and refuses a taken one', async () => {
    const id = await newTopic()
    await newTopic('Travel')

    const renamed = await put(`/topic/${id}`, { name: 'Sound of music' })

    expect(renamed.body.data).toEqual({
      id,
      name: 'Sound of music',
      slug: 'sound-of-music',
      difficulty: 'MEDIUM',
      status: 'DRAFT',
      theme: null
    })
    expect((await put(`/topic/${id}`, { name: 'Travel' })).body.errorCode).toBe('RES_002')
    expect((await post('/topic', { name: 'Travel' })).status).toBe(409)
    expect((await put(`/topic/${id}`, {})).status).toBe(422)
    expect((await put(`/topic/${'a'.repeat(24)}`, { name: 'Books' })).status).toBe(404)
  })

  it('[AC9] lists topics by status and name, paginated', async () => {
    const id = await newTopic()
    const other = await newTopic('Travel')
    await put(`/topic/${id}/status`, { status: 'ACTIVE' })
    await put(`/topic/${id}/status`, { status: 'INACTIVE' })

    expect((await get('/topic?status=DRAFT')).body.data.map((topic: { id: string }) => topic.id)).toEqual([other])
    const byStatus = await get('/topic?status=INACTIVE')
    expect(byStatus.body.data.map((topic: { id: string }) => topic.id)).toEqual([id])
    expect(byStatus.body.meta.total).toBe(1)
    expect((await get('/topic?search=trav')).body.data).toHaveLength(1)
  })

  it('gives the number of active questions of each topic in the list', async () => {
    const { id: forecastId } = await createForecast()
    const full = await addTopic(forecastId, { questions: 2, hidden: 1 })
    const empty = await addTopic(forecastId, { questions: 0 })

    const { data } = (await get('/topic')).body

    const counts = Object.fromEntries(
      data.map((topic: { id: string; questionCount: number }) => [topic.id, topic.questionCount])
    )
    expect(counts).toEqual({ [full.id]: 2, [empty.id]: 0 })
  })

  describe('[learning-path AC27, AC28] difficulty', () => {
    it('is MEDIUM unless it is sent, and an update without it keeps it', async () => {
      const easy = await post('/topic', { name: 'Hometown', difficulty: 'EASY' })
      expect((await post('/topic', { name: 'Music' })).body.data.difficulty).toBe('MEDIUM')
      expect(easy.body.data.difficulty).toBe('EASY')

      const path = `/topic/${easy.body.data.id}`
      expect((await put(path, { name: 'My hometown' })).body.data.difficulty).toBe('EASY')
      expect((await put(path, { name: 'My hometown', difficulty: 'HARD' })).body.data.difficulty).toBe('HARD')
      expect((await put(path, { name: 'My hometown', difficulty: 'hard' })).status).toBe(422)
      expect((await post('/topic', { name: 'Travel', difficulty: 'NOPE' })).status).toBe(422)
    })

    it('goes to the new topics of an import and not to the ones it reuses', async () => {
      await post('/topic', { name: 'Hometown', difficulty: 'EASY' })

      await post('/topic/import', { names: ['Hometown', 'Music'], difficulty: 'HARD' })
      await post('/topic/import', { names: ['Travel'] })

      const stored = await Topic.find().sort({ slug: 1 }).lean<{ slug: string; difficulty: string }[]>()
      expect(stored.map((topic) => [topic.slug, topic.difficulty])).toEqual([
        ['hometown', 'EASY'],
        ['music', 'HARD'],
        ['travel', 'MEDIUM']
      ])
      expect((await post('/topic/import', { names: ['Books'], difficulty: 'NOPE' })).status).toBe(422)
    })

    it('filters the list, and a topic stored without it counts as MEDIUM', async () => {
      await post('/topic', { name: 'Hometown', difficulty: 'EASY' })
      await newTopic('Music')
      await Topic.collection.insertOne({ name: 'Old', slug: 'old', status: 'ACTIVE', createdAt: new Date(0) })
      const names = async (difficulty: string) =>
        (await get(`/topic?difficulty=${difficulty}`)).body.data.map((topic: { name: string }) => topic.name)

      expect(await names('EASY')).toEqual(['Hometown'])
      expect(await names('MEDIUM')).toEqual(['Music', 'Old'])
      expect(await names('HARD')).toEqual([])
      expect((await get('/topic?search=old')).body.data[0].difficulty).toBe('MEDIUM')
      expect((await get('/topic?difficulty=NOPE')).status).toBe(422)
    })
  })

  describe('[learning-path-v2 AC1, AC2] theme', () => {
    it('is empty unless it is sent, and an update without it keeps it', async () => {
      const travel = await addTheme('travel', { name: 'Du lịch' })
      const created = await post('/topic', { name: 'Hometown', themeId: travel.id })
      expect(created.body.data.theme).toEqual({ id: travel.id, name: 'Du lịch' })
      expect((await post('/topic', { name: 'Music' })).body.data.theme).toBeNull()

      const path = `/topic/${created.body.data.id}`
      expect((await put(path, { name: 'My hometown' })).body.data.theme.id).toBe(travel.id)
      expect((await put(`${path}/status`, { status: 'ACTIVE' })).body.data.theme.id).toBe(travel.id)
      expect((await get(path)).body.data.theme.id).toBe(travel.id)
      expect((await put(path, { name: 'My hometown', themeId: null })).body.data.theme).toBeNull()
    })

    it('has to exist', async () => {
      const id = await newTopic()

      expect((await post('/topic', { name: 'Travel', themeId: 'a'.repeat(24) })).status).toBe(400)
      expect((await put(`/topic/${id}`, { name: 'Music', themeId: 'a'.repeat(24) })).status).toBe(400)
      expect((await post('/topic', { name: 'Travel', themeId: 'travel' })).status).toBe(422)
      expect(await Topic.countDocuments()).toBe(1)
    })

    it('filters the list by theme and by no theme, also for a topic stored before the field', async () => {
      const [travel, arts] = [await addTheme('travel'), await addTheme('arts')]
      await post('/topic', { name: 'Holidays', themeId: travel.id })
      await post('/topic', { name: 'Music', themeId: arts.id })
      await newTopic('Rain')
      await Topic.collection.insertOne({ name: 'Old', slug: 'old', status: 'ACTIVE', createdAt: new Date(0) })
      const found = async (themeId: string) =>
        (await get(`/topic?themeId=${themeId}`)).body.data.map((topic: { name: string }) => topic.name)

      expect(await found(travel.id)).toEqual(['Holidays'])
      expect(await found('none')).toEqual(['Rain', 'Old'])
      expect((await get('/topic?themeId=nope')).status).toBe(422)
    })

    it('goes by its slug to the new topics of an import and not to the ones it reuses', async () => {
      const travel = await addTheme('travel')
      await newTopic('Hometown')

      expect((await post('/topic/import', { names: ['Hometown', 'Holidays'], theme: 'travel' })).status).toBe(201)
      const refused = await post('/topic/import', { names: ['Rain'], theme: 'nope' })

      expect([refused.status, refused.body.errorCode]).toEqual([422, 'REQ_001'])
      const stored = await Topic.find().sort({ slug: 1 }).lean()
      expect(stored.map((topic) => [topic.slug, topic.themeId && String(topic.themeId)])).toEqual([
        ['holidays', travel.id],
        ['hometown', null]
      ])
    })
  })

  it('[AC35] reads one topic by id, and answers 404 or 422 for a missing or malformed id', async () => {
    const id = await newTopic('Hometown')

    const found = await get(`/topic/${id}`)
    expect([found.status, found.body.data.id, found.body.data.name]).toEqual([200, id, 'Hometown'])
    expect((await get(`/topic/${'a'.repeat(24)}`)).status).toBe(404)
    expect((await get('/topic/not-an-id')).status).toBe(422)
  })

  it('[AC17] asks for a login and then the permission on every admin route of topic', async () => {
    const id = 'a'.repeat(24)
    const routes: ['get' | 'post' | 'put' | 'delete', string][] = [
      ['get', '/topic'],
      ['get', `/topic/${id}`],
      ['post', '/topic'],
      ['post', '/topic/import'],
      ['put', `/topic/${id}`],
      ['delete', `/topic/${id}`],
      ['put', `/topic/${id}/status`]
    ]
    const nobody = { Authorization: `Bearer ${accessTokenFor([])}` }

    for (const [method, path] of routes) {
      expect((await request(app)[method](`/api/v1${path}`)).status, path).toBe(401)
      const refused = await request(app)[method](`/api/v1${path}`).set(nobody)
      expect([refused.status, refused.body.errorCode], path).toEqual([403, 'PERM_001'])
    }
  })

  it('the detail needs TOPIC:VIEW and the delete needs TOPIC:DELETE, not the list or the update', async () => {
    const id = await newTopic()
    const without = (code: string) => ({
      Authorization: `Bearer ${accessTokenFor(['TOPIC:CREATE', 'TOPIC:UPDATE', 'TOPIC:LIST', 'TOPIC:VIEW', 'TOPIC:DELETE'].filter((c) => c !== code))}`
    })

    expect((await request(app).get(`/api/v1/topic/${id}`).set(without('TOPIC:VIEW'))).status).toBe(403)
    expect((await request(app).delete(`/api/v1/topic/${id}`).set(without('TOPIC:DELETE'))).status).toBe(403)
    expect(await Topic.countDocuments()).toBe(1)
  })
})
