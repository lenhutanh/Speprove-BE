import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PathProgressService } from '~/modules/learning-path/path-progress.service'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTask,
  fillForecast,
  finishSession,
  MONDAY,
  newLearner,
  paths,
  save,
  travelTo
} from './learning-path.fixtures'

const weeksOf = (userId: string, page = 1, limit = 12) =>
  container.resolve(PathProgressService).getWeeks(userId, { page, limit })

describe('history of the path', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    travelTo(MONDAY)
    await resetMongo()
    await seedPricing()
    harness.reset()
    fillForecast()
  })
  afterEach(() => vi.useRealTimers())

  it('[AC50] is empty before the survey', async () => {
    expect(await weeksOf(await newLearner())).toMatchObject({ data: [], meta: { total: 0, hasNext: false } })
  })

  it('[AC50] shows done, started and missed sessions with their results, newest week first', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5, studyDays: [1, 3, 5, 6] })
    await finishSession(userId, { overall: 5.5 })
    const { session } = await finishSession(userId, { overall: 5.5 })
    await answerTask(userId, session!.tasks[0])
    travelTo('2026-12-28')
    await paths().getMine(userId)

    const { data, meta } = await weeksOf(userId)
    expect(meta).toMatchObject({ total: 2 })
    expect(data).toMatchObject([
      { kind: 'PATH', number: 2, startDate: '2026-12-28', endDate: '2027-01-03', band: 5.5 },
      { kind: 'PATH', number: 1, startDate: MONDAY, endDate: '2026-12-27' }
    ])
    const [current, last] = data.map((week) => week.sessions.map((item) => item.state))
    // The session that was started moved here with its answer
    expect(current).toEqual(['STARTED', 'OPEN', 'OPEN', 'OPEN'])
    expect(last).toEqual(['DONE', 'DONE', 'STARTED', 'MISSED'])

    const answered = data[1].sessions[0].tasks.find((task) => task.type === 'ANSWER')!
    expect(answered).toMatchObject({ done: true, result: { overall: 5.5 } })
    expect(answered.attemptId).not.toBeNull()
  })

  it('[AC50] keeps only what was done of a starter week, and comes in pages', async () => {
    const userId = await newLearner()
    await save(userId)
    await finishSession(userId)
    await save(userId, { speakingBand: 5 })

    const { data } = await weeksOf(userId)
    expect(data.map(({ kind, number }) => [kind, number])).toEqual([
      ['PATH', 1],
      ['STARTER', null]
    ])
    expect(data[1].sessions.map((session) => session.state)).toEqual(['DONE'])
    expect(await weeksOf(userId, 2, 1)).toMatchObject({
      data: [{ kind: 'STARTER' }],
      meta: { page: 2, hasNext: false }
    })
  })

  it('[AC50] leaves out a starter week in which nothing was done', async () => {
    const userId = await newLearner()
    await save(userId)
    await save(userId, { speakingBand: 5 })
    expect((await weeksOf(userId)).data.map((week) => week.kind)).toEqual(['PATH'])
  })
})
