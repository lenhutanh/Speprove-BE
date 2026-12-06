import express from 'express'
import mongoose, { Schema, Types } from 'mongoose'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { errorMiddleware } from '~/core/middlewares/error.middleware'
import { createApp } from '~/main/app'
import { GROUP_KIND } from '~/modules/account/group/group.constants'
import { Group } from '~/modules/account/group/group.model'
import { startMongo, stopMongo } from '../helpers/mongo'
import { setupTestContainer } from '../helpers/test-container'
import { accessTokenFor } from '../helpers/tokens'

const TAKEN_EMAIL = 'taken@example.com'
const UNREACHABLE_DATABASE = 'mongodb://127.0.0.1:1'

const Probe = mongoose.model(
  'ErrorProbe',
  new Schema({ email: { type: String, required: true, unique: true }, note: String })
)

function appThatRuns(work: () => Promise<unknown>) {
  const app = express()
  app.get('/', async (_req, res, next) => {
    try {
      await work()
      res.json({ ok: true })
    } catch (error) {
      next(error)
    }
  })
  app.use(errorMiddleware)
  return app
}

describe('error answers', () => {
  let app: ReturnType<typeof createApp>

  beforeAll(async () => {
    setupTestContainer()
    app = createApp({ readinessChecks: {} })
    await startMongo()
    await Probe.syncIndexes()
    await Probe.create({ email: TAKEN_EMAIL })
  })
  afterAll(stopMongo)

  it.fails('a duplicate raised by bulkWrite answers JSON 409', async () => {
    const res = await request(
      appThatRuns(() => Probe.bulkWrite([{ insertOne: { document: { email: TAKEN_EMAIL } } }]))
    ).get('/')

    expect(res.status).toBe(409)
    expect(res.body.errorCode).toBe('RES_002')
  })

  it.fails('a duplicate does not echo the value', async () => {
    const res = await request(appThatRuns(() => Probe.create({ email: TAKEN_EMAIL }))).get('/')

    expect(res.status).toBe(409)
    expect(JSON.stringify(res.body)).not.toContain(TAKEN_EMAIL)
  })

  it.fails('a Mongoose validation error answers 500 without Mongoose text', async () => {
    const res = await request(appThatRuns(() => Probe.create({ note: 'no email' }))).get('/')

    expect(res.status).toBe(500)
    expect(JSON.stringify(res.body)).not.toContain('Path')
  })

  it.fails('a malformed JSON body answers 400 REQ_002', async () => {
    const res = await request(app).post('/api/v1/auth/login').set('Content-Type', 'application/json').send('{"email":')

    expect(res.status).toBe(400)
    expect(res.body.errorCode).toBe('REQ_002')
  })

  it.fails('a body over the limit answers 413 REQ_003', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'learner@example.com', password: 'x'.repeat(200_000) })

    expect(res.status).toBe(413)
    expect(res.body.errorCode).toBe('REQ_003')
  })

  it.fails('a database that cannot be reached answers 503 SYS_004', async () => {
    const client = new mongoose.mongo.MongoClient(UNREACHABLE_DATABASE, { serverSelectionTimeoutMS: 200 })
    const res = await request(appThatRuns(() => client.connect())).get('/')

    expect(res.status).toBe(503)
    expect(res.body.errorCode).toBe('SYS_004')
  })

  it.fails('a resource that does not exist answers RES_001', async () => {
    const res = await request(app)
      .get(`/api/v1/attempt/${new Types.ObjectId()}`)
      .set({ Authorization: `Bearer ${accessTokenFor()}` })

    expect(res.status).toBe(404)
    expect(res.body.errorCode).toBe('RES_001')
  })

  it.fails('a missing permission answers PERM_001', async () => {
    const group = await Group.create({ name: 'permission probe', kind: GROUP_KIND.USER, permissionIds: [] })
    const res = await request(app)
      .get(`/api/v1/group/${group._id}`)
      .set({ Authorization: `Bearer ${accessTokenFor()}` })

    expect(res.status).toBe(403)
    expect(res.body.errorCode).toBe('PERM_001')
  })

  it.fails('a success answer carries requestId', async () => {
    const res = await request(app).get('/api/v1/forecast')

    expect(res.status).toBe(200)
    expect(res.body.requestId).toEqual(expect.any(String))
  })
})
