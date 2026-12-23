import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTest,
  balanceOf,
  fillForecast,
  finishTest,
  MONDAY,
  newLearner,
  paths,
  save,
  travelTo
} from './learning-path.fixtures'

// 5.0 to 5.5 takes 10 weeks: the last one starts on this day
const LAST_WEEK = '2027-02-22'
const STUDIED_ENOUGH = { 'current.minutesDone': 450, 'current.sessionsDone': 15 }

/** A learner at 5.0 aiming for 6.5, at the end of the first milestone. */
const learnerAtMilestone = async (overrides: Parameters<typeof save>[1] = {}) => {
  const userId = await newLearner()
  await save(userId, { speakingBand: 5, ...overrides })
  await LearningPath.updateOne({ userId }, { $set: STUDIED_ENOUGH })
  travelTo(LAST_WEEK)
  return userId
}

const takeTest = async (userId: string, overall: number) => {
  const { mockTestId } = await paths().startTest(userId)
  await answerTest(userId, mockTestId, 0)
  await finishTest(mockTestId, 'COMPLETED', overall)
  return mockTestId
}

describe('milestone test', () => {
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

  it('[AC25, AC40] opens in the last planned week and stays open, while the sessions go on', async () => {
    const userId = await learnerAtMilestone()
    for (const day of [LAST_WEEK, '2027-04-05']) {
      travelTo(day)
      const path = await paths().getMine(userId)
      expect(path.test).toEqual({ kind: 'milestone', state: 'AVAILABLE', mockTestId: null })
      expect(path.session).not.toBeNull()
    }
  })

  it('[AC41, AC43, AC45] a passed one moves to the next milestone and pays 50 credits once', async () => {
    const userId = await learnerAtMilestone()
    const mockTestId = await takeTest(userId, 5.5)
    const [path, ...others] = await Promise.all([1, 2, 3].map(() => paths().getMine(userId)))

    for (const item of [path, ...others, await paths().getMine(userId)]) {
      expect(item).toMatchObject({ stage: 'ACTIVE', balance: 150, test: null })
    }
    expect(path.level).toMatchObject({ overall: 5.5, source: 'MILESTONE' })
    expect(path.journey!.milestones).toMatchObject([
      { band: 5.5, state: 'PASSED', reward: 0 },
      { band: 6, state: 'CURRENT', reward: 50 },
      { band: 6.5, state: 'LATER', reward: 50 }
    ])
    expect(path.news).toMatchObject([
      { key: mockTestId, type: 'MILESTONE_PASSED', points: 50, passed: { from: 5, to: 5.5, weeks: 9, sessions: 15 } }
    ])

    expect(await balanceOf(userId)).toBe(150)
    const rows = await CreditLog.find({ userId }).lean()
    expect(rows).toMatchObject([
      {
        amount: 50,
        refType: 'reward',
        descriptionKey: 'credit_log.milestone_reward',
        descriptionMetadata: { band: 5.5 }
      }
    ])
    expect(String(rows[0].refId)).toBe(mockTestId)
    expect(await LearningWeek.findOne({ userId }).sort({ startDate: -1 }).lean()).toMatchObject({ band: 6 })
  })

  it('[AC41] completes the path when the result reaches the target', async () => {
    const userId = await learnerAtMilestone()
    await takeTest(userId, 7)
    expect(await paths().getMine(userId)).toMatchObject({ stage: 'COMPLETED', level: { overall: 7 }, balance: 150 })
  })

  it('[AC43] pays a band once, also after the learner went back to a lower level', async () => {
    const userId = await learnerAtMilestone()
    await takeTest(userId, 5.5)
    await paths().getMine(userId)

    await save(userId, { speakingBand: 5 })
    await LearningPath.updateOne({ userId }, { $set: STUDIED_ENOUGH })
    travelTo('2027-05-03')
    await takeTest(userId, 5.5)

    expect(await paths().getMine(userId)).toMatchObject({ level: { overall: 5.5, source: 'MILESTONE' }, balance: 150 })
  })

  it('[AC41] a lower one keeps the learner in the milestone and opens another after the wait', async () => {
    const userId = await learnerAtMilestone()
    await takeTest(userId, 4.5)
    const path = await paths().getMine(userId)
    expect(path).toMatchObject({ level: { overall: 5, source: 'ENTERED' }, balance: 100, news: [] })
    expect(path.journey!.milestones[0]).toMatchObject({ band: 5.5, state: 'CURRENT' })
    expect(path.test?.kind).not.toBe('milestone')

    await LearningPath.updateOne({ userId }, { $set: { 'current.minutesDone': 240 } })
    travelTo('2027-03-28')
    expect((await paths().getMine(userId)).test?.kind).not.toBe('milestone')
    travelTo('2027-03-29')
    expect((await paths().getMine(userId)).test).toMatchObject({ kind: 'milestone', state: 'AVAILABLE' })
  })

  it('[AC39] opens early for a learner who already answers at the band', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    travelTo('2027-01-18')
    for (let count = 0; count < 10; count++) await addAnswer(userId, new Date(), { part: 1 })
    expect((await paths().getMine(userId)).test).toMatchObject({ kind: 'milestone', state: 'AVAILABLE' })
  })

  it('[AC9, AC40] a failed one can be taken again, and an open one is resumed', async () => {
    const userId = await learnerAtMilestone()
    const { mockTestId } = await paths().startTest(userId)
    expect(await paths().startTest(userId)).toEqual({ mockTestId })
    await finishTest(mockTestId, 'FAILED')
    expect((await paths().getMine(userId)).test).toEqual({ kind: 'milestone', state: 'FAILED', mockTestId })
    expect((await paths().startTest(userId)).mockTestId).not.toBe(mockTestId)
  })
})
