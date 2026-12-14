import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { Topic } from '~/modules/content/topic/topic.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { setupTestContainer } from '../../support/test-container'
import { accessTokenFor } from '../../support/tokens'

const asAdmin = {
  Authorization: `Bearer ${accessTokenFor(['TOPIC:CREATE', 'TOPIC:UPDATE', 'TOPIC:LIST'])}`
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
  const post = (path: string, body: object) => request(app).post(`/api/v1${path}`).set(asAdmin).send(body)
  const put = (path: string, body: object) => request(app).put(`/api/v1${path}`).set(asAdmin).send(body)
  const newTopic = async (name = 'Music') => (await post('/topic', { name })).body.data.id as string

  it('[AC1] creates a topic as ACTIVE, without soft delete fields', async () => {
    const topic = await post('/topic', { name: 'Music' })

    expect(topic.status).toBe(201)
    expect(topic.body.data.status).toBe('ACTIVE')
    expect(await Topic.findOne().lean()).not.toHaveProperty('deletedAt')
  })

  it('[AC1] takes ACTIVE or INACTIVE as a status and nothing else', async () => {
    const id = await newTopic()
    const path = `/topic/${id}/status`

    expect((await put(path, { status: 0 })).status).toBe(422)
    expect((await put(path, { status: 'INACTIVE' })).status).toBe(200)
    expect((await Topic.findOne().lean<{ status: string }>())?.status).toBe('INACTIVE')
  })

  it('[AC18] refuses a topic name longer than its limit', async () => {
    expect((await post('/topic', { name: tooLong(150) })).status).toBe(422)
    expect(await Topic.countDocuments()).toBe(0)
  })

  it('[AC4] takes a new slug on rename and refuses a taken one', async () => {
    const id = await newTopic()
    await newTopic('Travel')

    const renamed = await put(`/topic/${id}`, { name: 'Sound of music' })

    expect(renamed.body.data).toEqual({ id, name: 'Sound of music', slug: 'sound-of-music', status: 'ACTIVE' })
    expect((await put(`/topic/${id}`, { name: 'Travel' })).body.errorCode).toBe('RES_002')
    expect((await post('/topic', { name: 'Travel' })).status).toBe(409)
    expect((await put(`/topic/${id}`, {})).status).toBe(422)
    expect((await put(`/topic/${'a'.repeat(24)}`, { name: 'Books' })).status).toBe(404)
  })

  it('[AC9] lists topics by status and name, paginated', async () => {
    const id = await newTopic()
    await newTopic('Travel')
    await put(`/topic/${id}/status`, { status: 'INACTIVE' })

    const byStatus = await get('/topic?status=INACTIVE')
    expect(byStatus.body.data.map((topic: { id: string }) => topic.id)).toEqual([id])
    expect(byStatus.body.meta.total).toBe(1)
    expect((await get('/topic?search=trav')).body.data).toHaveLength(1)
  })

  it('[AC17] asks for a login and then the permission on every admin route of topic', async () => {
    const id = 'a'.repeat(24)
    const routes: ['get' | 'post' | 'put', string][] = [
      ['get', '/topic'],
      ['post', '/topic'],
      ['put', `/topic/${id}`],
      ['put', `/topic/${id}/status`]
    ]
    const nobody = { Authorization: `Bearer ${accessTokenFor([])}` }

    for (const [method, path] of routes) {
      expect((await request(app)[method](`/api/v1${path}`)).status, path).toBe(401)
      const refused = await request(app)[method](`/api/v1${path}`).set(nobody)
      expect([refused.status, refused.body.errorCode], path).toEqual([403, 'PERM_001'])
    }
  })
})
