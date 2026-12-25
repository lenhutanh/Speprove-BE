import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { PathProgressService } from '~/modules/learning-path/path-progress.service'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTest,
  fillForecast,
  finishTest,
  MONDAY,
  newLearner,
  paths,
  save,
  startTest,
  travelTo
} from './learning-path.fixtures'

const progress = () => container.resolve(PathProgressService)
const at = (day: string) => new Date(`${day}T10:00:00+07:00`)

const addMeasured = async (
  userId: string,
  day: string,
  bands: object,
  speechRateWpm: number,
  pauseRatePerMin: number
) => {
  const attemptId = await addAnswer(userId, at(day), { summary: bands })
  await AttemptAnalysis.insertMany([{ attemptId, runs: 1, features: { fluency: { speechRateWpm, pauseRatePerMin } } }])
}

describe('progress of a learner', () => {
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

  it('[AC30] has no figure at all when there is too little data, never a zero', async () => {
    const userId = await newLearner()
    expect(await progress().getProgress(userId)).toEqual({ tests: [], recent: null, weeks: [] })

    await save(userId, { speakingBand: 5 })
    expect(await progress().getProgress(userId)).toEqual({
      tests: [],
      recent: null,
      weeks: [{ number: 1, startDate: MONDAY, criteria: null, speechRateWpm: null, pausesPerMinute: null }]
    })
  })

  it('[AC30] gives the averages of each week, also for answers outside the path', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    await addMeasured(userId, '2026-12-21', { fluency: 4.5 }, 90, 15)
    await addMeasured(userId, '2026-12-27', { fluency: 5 }, 101, 12)
    await addAnswer(userId, at('2027-01-04'), { summary: { fluency: 5.5 } })
    await addAnswer(userId, at('2027-01-05'), { summary: { fluency: 1, transcriptPreview: '' } })
    travelTo('2027-01-06')

    const { weeks, recent } = await progress().getProgress(userId)
    expect(weeks).toMatchObject([
      { number: 1, startDate: MONDAY, criteria: { fluency: 4.8 }, speechRateWpm: 95.5, pausesPerMinute: 13.5 },
      { number: 2, startDate: '2026-12-28', criteria: null, speechRateWpm: null },
      { number: 3, startDate: '2027-01-04', criteria: { fluency: 5.5, lexical: 6 }, speechRateWpm: null }
    ])
    expect(recent).toMatchObject({ answers: 3, criteria: { fluency: 5 } })
  })

  it('[AC30] shows the last 12 weeks', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    travelTo('2027-04-05')
    const { weeks } = await progress().getProgress(userId)
    expect(weeks).toHaveLength(12)
    expect([weeks[0].number, weeks[11].number]).toEqual([5, 16])
  })

  it('[AC30] lists the tests that counted, oldest first', async () => {
    const userId = await newLearner()
    await save(userId)
    const take = async (overall: number, wordless = 0) => {
      const { mockTestId } = await startTest(userId)
      await answerTest(userId, mockTestId, wordless)
      await finishTest(mockTestId, 'COMPLETED', overall)
      await paths().getMine(userId)
      return mockTestId
    }
    await take(1, 6)
    const placement = await take(5)
    await LearningPath.updateOne({ userId }, { $set: { 'current.minutesDone': 450 } })
    travelTo('2027-02-22')
    const milestone = await take(5.5)

    expect((await progress().getProgress(userId)).tests).toMatchObject([
      { id: placement, kind: 'placement', overall: 5 },
      { id: milestone, kind: 'milestone', overall: 5.5 }
    ])
  })
})
