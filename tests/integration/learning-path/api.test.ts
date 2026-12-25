import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createApp } from '~/main/app'
import { vietnamDate } from '~/core/utils/period.util'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { addAnswer } from '../../support/attempts'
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
      post: (path: string, body?: object) =>
        request(app).post(`${BASE}${path}`).set('Authorization', authorization).send(body)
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
    for (const path of ['/me', '/pace-options', '/progress', '/week', '/review', `/report/${oid()}`]) {
      expect((await request(app).get(BASE + path)).status).toBe(401)
    }
    expect((await request(app).put(`${BASE}/goal`).send(GOAL)).status).toBe(401)
    expect((await request(app).post(`${BASE}/test`)).status).toBe(401)
    expect((await request(app).put(`${BASE}/session/${oid()}/finish`)).status).toBe(401)
    expect((await request(app).put(`${BASE}/task/${oid()}/swap`)).status).toBe(401)
    expect((await request(app).put(`${BASE}/reminder`).send({ isOn: true, hour: 8 })).status).toBe(401)
  })

  it('[learning-path-v2 AC58] reminds at 19:00 until the learner sets another hour or turns it off', async () => {
    const learner = as(await newLearner())
    expect((await learner.put('/reminder', { isOn: true, hour: 8 })).status).toBe(409)
    expect((await learner.get('/me')).body.data.reminder).toBeNull()

    expect((await learner.put('/goal', GOAL)).body.data.reminder).toEqual({ isOn: true, hour: 19 })
    expect((await learner.put('/reminder', { isOn: false, hour: 8 })).body.data.reminder).toEqual({
      isOn: false,
      hour: 8
    })
    expect((await learner.get('/me')).body.data.reminder).toEqual({ isOn: false, hour: 8 })

    for (const body of [{ isOn: true, hour: 5 }, { isOn: true, hour: 23 }, { isOn: true, hour: 8.5 }, { hour: 8 }]) {
      expect((await learner.put('/reminder', body)).status).toBe(422)
    }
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

  it('[learning-path-v2 AC13, AC53] closes only an open review or Mini test of the caller', async () => {
    const learner = as(await newLearner())
    const { session } = (await learner.put('/goal', GOAL)).body.data
    expect((await learner.put(`/session/${session.id}/finish`)).status).toBe(409)
    expect((await learner.put(`/session/${oid()}/finish`)).status).toBe(409)
    expect((await learner.put('/session/nothing/finish')).status).toBe(422)
    expect((await as(await newLearner()).put(`/session/${session.id}/finish`)).status).toBe(409)
  })

  it('[learning-path-v2 AC48] swaps a question that was not answered, at the same price', async () => {
    const userId = await newLearner()
    const learner = as(userId)
    const { session } = (await learner.put('/goal', GOAL)).body.data
    const [first, ...others] = session.tasks

    const swapped = await learner.put(`/task/${first.id}/swap`)
    expect(swapped.status).toBe(200)
    const { session: after, balance } = swapped.body.data
    expect(after).toMatchObject({ id: session.id, points: session.points })
    expect(after.tasks).toHaveLength(session.tasks.length)
    expect(after.tasks[0].question.id).not.toBe(first.question.id)
    expect(after.tasks.slice(1)).toEqual(others)
    expect(balance).toBe(100)

    expect((await learner.put(`/task/${first.id}/swap`)).status).toBe(409)
    expect((await learner.put('/task/nothing/swap')).status).toBe(422)
    expect((await as(await newLearner()).put(`/task/${after.tasks[0].id}/swap`)).status).toBe(409)

    const { id, part, question } = after.tasks[1]
    await addAnswer(userId, new Date(), { part, questionId: question.id, status: 'PENDING', summary: null })
    expect((await learner.put(`/task/${id}/swap`)).status).toBe(409)
  })

  it('[learning-path-v2 AC52] answers a page of questions to review', async () => {
    const userId = await newLearner()
    const learner = as(userId)
    expect((await learner.get('/review')).body).toMatchObject({ data: [], meta: { total: 0 } })
    await learner.put('/goal', GOAL)
    const { questionId } = harness.units[0].questions[0]
    await addAnswer(userId, new Date(Date.now() - 172_800_000), { questionId, summary: { overall: 4 } })
    expect((await learner.get('/review?page=1&limit=5')).body).toMatchObject({
      data: [{ question: { id: questionId }, part: 1, band: 4, improve: { criterion: 'fluency' } }],
      meta: { page: 1, limit: 5, total: 1 }
    })
    expect((await learner.get('/review?limit=0')).status).toBe(422)
  })

  it('[AC3] gives the weeks and what a week costs for each pace and number of days', async () => {
    const learner = as(await newLearner())
    const { data } = (await learner.get('/pace-options?from=5&target=6.5')).body
    expect(data.map(({ pace, minutes }: { pace: string; minutes: number }) => [pace, minutes])).toEqual([
      ['LIGHT', 15],
      ['NORMAL', 30],
      ['FAST', 45]
    ])
    expect(data[1].byDays['3']).toEqual({
      credits: 65,
      weeks: 10,
      totalWeeks: 34,
      fits: true,
      reachableBand: null
    })
    expect(Object.keys(data[1].byDays)).toEqual(['3', '4', '5', '6', '7'])

    const unknown = (await learner.get('/pace-options')).body.data
    expect(unknown[1].byDays['3']).toEqual({
      credits: 65,
      weeks: 10,
      totalWeeks: null,
      fits: null,
      reachableBand: null
    })
    expect((await learner.get('/pace-options?target=99')).status).toBe(422)
  })

  it('[learning-path-v2 AC37, AC38] tells which band fits before the exam, as the path page does', async () => {
    const learner = as(await newLearner())
    const exam = (weeks: number) => vietnamDate(new Date(Date.now() + weeks * 7 * 86_400_000))
    const fitOf = async (query: string) => {
      const { fits, reachableBand } = (await learner.get(`/pace-options?${query}`)).body.data[1].byDays['3']
      return { fits, reachableBand }
    }

    expect(await fitOf(`from=5&target=6.5&examDate=${exam(34)}`)).toEqual({ fits: true, reachableBand: null })
    expect(await fitOf(`from=5&target=6.5&examDate=${exam(12)}`)).toEqual({ fits: false, reachableBand: 5.5 })
    expect(await fitOf(`from=5&target=6.5&examDate=${exam(3)}`)).toEqual({ fits: false, reachableBand: null })
    expect(await fitOf(`target=6.5&examDate=${exam(3)}`)).toEqual({ fits: null, reachableBand: null })
    expect((await learner.get('/pace-options?examDate=2020-01-01')).status).toBe(422)

    const saved = await learner.put('/goal', { ...GOAL, examDate: exam(12) })
    expect(saved.body.data.tight).toEqual({ reachableBand: 5.5 })
  })

  it('[AC7] starts the placement test and returns the same one again', async () => {
    const learner = as(await newLearner())
    expect((await learner.post('/test')).status).toBe(409)
    await learner.put('/goal', { ...GOAL, speakingBand: undefined })
    const first = await learner.post('/test')
    expect(first.body.data).toEqual({ mockTestId: expect.any(String) })
    expect((await learner.post('/test')).body.data).toEqual(first.body.data)
    expect((await learner.post('/test', { kind: 'placement', acceptedPoints: 0 })).body.data).toEqual(first.body.data)
    expect((await learner.post('/test', { kind: 'mini' })).status).toBe(409)
    expect((await learner.post('/test', { kind: 'full_test' })).status).toBe(422)
    expect((await learner.post('/test', { acceptedPoints: -1 })).status).toBe(422)
  })

  it('[learning-path-v2 AC25] answers 404 for a test without a report', async () => {
    const learner = as(await newLearner())
    expect((await learner.get(`/report/${oid()}`)).status).toBe(404)
    expect((await learner.get('/report/nothing')).status).toBe(422)
  })

  it('[learning-path-v2 AC34, AC36] refuses a band below the measured one and shows the practice average', async () => {
    const userId = await newLearner()
    const learner = as(userId)
    await learner.put('/goal', GOAL)
    await LearningPath.updateOne({ userId }, { $set: { measuredBand: 5 } })
    const refused = await learner.put('/goal', { ...GOAL, speakingBand: 4.5 })
    expect(refused.status).toBe(422)
    expect(refused.body).toMatchObject({ errorCode: 'REQ_001', errors: { speakingBand: expect.any(String) } })

    for (const [part, overall] of [5, 5.5, 5].entries()) {
      const band = { overall, fluency: overall, pronunciation: overall, lexical: overall, grammar: overall }
      await addAnswer(userId, new Date(), { part: part + 1, summary: band })
    }
    expect((await learner.get('/me')).body.data).toMatchObject({
      level: { overall: 5, measured: 5, practice: 5.1 },
      encouragement: null
    })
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
