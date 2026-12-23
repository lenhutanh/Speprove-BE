import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import { accessTokenForUser } from '../../support/tokens'
import { fillForecast, newLearner } from './learning-path.fixtures'

const BASE = '/api/v1/learning-path'
const GOAL = { targetBand: 6.5, examDate: null, studyDays: [1, 3, 5], pace: 'NORMAL', speakingBand: 5 }

describe('learning path API', () => {
  let app: ReturnType<typeof createApp>
  const as = (userId: string) => {
    const authorization = `Bearer ${accessTokenForUser(userId)}`
    return {
      get: (path: string) => request(app).get(`${BASE}${path}`).set('Authorization', authorization),
      put: (path: string, body?: object) =>
        request(app).put(`${BASE}${path}`).set('Authorization', authorization).send(body),
      post: (path: string) => request(app).post(`${BASE}${path}`).set('Authorization', authorization)
    }
  }

  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
    app = createApp()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    await resetMongo()
    await seedPricing()
    harness.reset()
    fillForecast()
  })

  it('[AC32] answers 401 without a session', async () => {
    for (const path of ['/me', '/pace-options', '/progress', '/week']) {
      expect((await request(app).get(BASE + path)).status).toBe(401)
    }
    expect((await request(app).put(`${BASE}/goal`).send(GOAL)).status).toBe(401)
    expect((await request(app).post(`${BASE}/test`)).status).toBe(401)
    expect((await request(app).put(`${BASE}/task/${oid()}/complete`)).status).toBe(401)
  })

  it('[AC2, AC21] shows the survey stage first, then the path without any content difficulty', async () => {
    const learner = as(await newLearner())
    const before = await learner.get('/me')
    expect(before.body.data).toMatchObject({ stage: 'SURVEY', goal: null, session: null, balance: 100 })

    expect((await learner.put('/goal', GOAL)).status).toBe(200)
    const after = await learner.get('/me')
    expect(after.body.data).toMatchObject({ stage: 'ACTIVE', goal: { targetBand: 6.5, pace: 'NORMAL' } })
    expect(JSON.stringify(after.body)).not.toContain('difficulty')
  })

  it('[AC4] refuses an invalid survey with 422 and saves nothing', async () => {
    const learner = as(await newLearner())
    const invalid = [
      { targetBand: 6.3 },
      { targetBand: null },
      { examDate: '2020-01-01' },
      { studyDays: [1, 2] },
      { studyDays: [1, 1, 2] },
      { studyDays: [1, 2, 8] },
      { pace: 'SLOW' },
      { speakingBand: 9.5 },
      { speakingBand: 5.2 }
    ]
    for (const change of invalid) {
      expect((await learner.put('/goal', { ...GOAL, ...change })).status, JSON.stringify(change)).toBe(422)
    }
    expect((await learner.get('/me')).body.data.stage).toBe('SURVEY')
  })

  it('[AC22, AC32] marks a vocabulary task of the caller, and no other task', async () => {
    const learner = as(await newLearner())
    const { session } = (await learner.put('/goal', GOAL)).body.data
    const idOf = (type: string) => session.tasks.find((task: { type: string }) => task.type === type).id

    const done = await learner.put(`/task/${idOf('VOCAB')}/complete`)
    expect(done.status).toBe(200)
    expect(done.body.data.session.tasks.filter((task: { done: boolean }) => task.done)).toHaveLength(1)
    expect((await learner.put(`/task/${idOf('ANSWER')}/complete`)).status).toBe(409)

    const other = as(await newLearner())
    await other.put('/goal', GOAL)
    expect((await other.put(`/task/${idOf('VOCAB')}/complete`)).status).toBe(404)
  })

  it('[AC3, AC47] gives credits per week and weeks for each pace and number of days', async () => {
    const learner = as(await newLearner())
    const { data } = (await learner.get('/pace-options?from=5&target=6.5')).body
    expect(data.map(({ pace, minutes }: { pace: string; minutes: number }) => [pace, minutes])).toEqual([
      ['LIGHT', 15],
      ['NORMAL', 30],
      ['FAST', 45]
    ])
    expect(data[1].byDays['3']).toEqual({ credits: 100, weeks: 10, totalWeeks: 34 })
    expect(Object.keys(data[1].byDays)).toEqual(['3', '4', '5', '6', '7'])

    const unknown = (await learner.get('/pace-options')).body.data
    expect(unknown[1].byDays['3']).toEqual({ credits: 100, weeks: 10, totalWeeks: null })
    expect((await learner.get('/pace-options?target=99')).status).toBe(422)
  })

  it('[AC7] starts the placement test and returns the same one again', async () => {
    const learner = as(await newLearner())
    expect((await learner.post('/test')).status).toBe(409)
    await learner.put('/goal', { ...GOAL, speakingBand: undefined })
    const first = await learner.post('/test')
    expect(first.body.data).toEqual({ mockTestId: expect.any(String) })
    expect((await learner.post('/test')).body.data).toEqual(first.body.data)
  })

  it('[AC30, AC50] answers the progress and a page of weeks of the caller', async () => {
    const learner = as(await newLearner())
    await learner.put('/goal', GOAL)

    const progress = await learner.get('/progress')
    expect(progress.status).toBe(200)
    expect(progress.body.data).toMatchObject({ tests: [], recent: null })

    const weeks = await learner.get('/week?page=1&limit=5')
    expect(weeks.body).toMatchObject({ data: [{ kind: 'PATH', number: 1 }], meta: { page: 1, limit: 5, total: 1 } })
    expect(JSON.stringify(weeks.body)).not.toContain('difficulty')
    expect((await learner.get('/week?limit=0')).status).toBe(422)
  })
})
