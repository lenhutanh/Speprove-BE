import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Account } from '~/modules/account/account.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { LearningStage } from '~/modules/learning-path/learning-stage.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTest,
  balanceOf,
  bands,
  fillForecast,
  finishSession,
  finishStage,
  finishTest,
  MONDAY,
  newLearner,
  paths,
  save,
  startTest,
  travelTo
} from './learning-path.fixtures'

// 9 weeks after the start
const LATER = '2027-02-22'
const AFTER_ONE_STAGE = { 'step.number': 2, 'current.minutesDone': 450, 'current.sessionsDone': 15 }

/** A finished stage in which every part has this score. */
const addStage = async (userId: string, number: number, score: number, themes: { id: string; name: string }[] = []) =>
  await LearningStage.insertMany([
    {
      userId,
      number,
      plan: ['PART_1', 'MINI_TEST'],
      themes,
      focus: { part: null, criterion: null },
      startedAt: new Date(),
      endedAt: new Date(),
      testId: oid(),
      report: {
        parts: [1, 2, 3].map((part) => ({ part, practice: score, test: score })),
        grown: null,
        weak: null,
        next: { part: null, criterion: null },
        points: 10
      }
    }
  ])

/** A learner at 5.0 aiming for 6.5, whose first stage has this score. */
const learnerAtMilestone = async (
  overrides: Parameters<typeof save>[1] = {},
  score = 5.5,
  themes: { id: string; name: string }[] = []
) => {
  const userId = await newLearner()
  await save(userId, { speakingBand: 5, ...overrides })
  await addStage(userId, 1, score, themes)
  await LearningPath.updateOne({ userId }, { $set: AFTER_ONE_STAGE })
  travelTo(LATER)
  return userId
}

const takeTest = async (userId: string, overall: number) => {
  const { mockTestId } = await startTest(userId)
  await answerTest(userId, mockTestId, 0, bands(overall))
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

  it('[learning-path-v2 AC27] opens normally when the planned time and half its minutes are reached, even below band', async () => {
    const userId = await learnerAtMilestone({}, 5.4)
    travelTo('2027-02-21')
    expect((await paths().getMine(userId)).test).toMatchObject({ kind: 'placement' })
    await expect(startTest(userId, { kind: 'milestone' })).rejects.toMatchObject({ statusCode: 409 })

    travelTo(LATER)
    expect((await paths().getMine(userId)).test).toEqual({
      kind: 'milestone',
      state: 'AVAILABLE',
      mockTestId: null,
      points: 0
    })
  })

  it('[learning-path-v2 AC27] stays open while the sessions go on, also after a weaker stage', async () => {
    const userId = await learnerAtMilestone()
    await addStage(userId, 2, 5)
    await LearningPath.updateOne({ userId }, { $set: { 'step.number': 3 } })
    for (const day of [LATER, '2027-04-05']) {
      travelTo(day)
      const path = await paths().getMine(userId)
      expect(path.test).toEqual({ kind: 'milestone', state: 'AVAILABLE', mockTestId: null, points: 0 })
      expect(path.session).not.toBeNull()
      expect(path.level).toMatchObject({ stageScore: 5 })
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
      { band: 5.5, state: 'PASSED', reward: 0, passedAt: expect.any(Date) },
      { band: 6, state: 'CURRENT', reward: 50, passedAt: null },
      { band: 6.5, state: 'LATER', reward: 50, passedAt: null }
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

  it('[AC41] completes the path when the result reaches the target, and pays at most 100 credits', async () => {
    const userId = await learnerAtMilestone()
    await takeTest(userId, 7)
    expect(await paths().getMine(userId)).toMatchObject({ stage: 'COMPLETED', level: { overall: 7 }, balance: 200 })
    expect(await CreditLog.find({ userId }).lean()).toMatchObject([{ amount: 100 }])
  })

  it('[learning-path-v2 AC34] the band cannot go below the measured one, and can go above it and back', async () => {
    const userId = await learnerAtMilestone()
    await takeTest(userId, 5.5)
    expect((await paths().getMine(userId)).level).toMatchObject({ overall: 5.5, measured: 5.5 })

    await expect(save(userId, { speakingBand: 5 })).rejects.toMatchObject({
      statusCode: 422,
      errors: { speakingBand: expect.any(String) }
    })
    expect((await save(userId, { speakingBand: 6 })).level).toMatchObject({ overall: 6, measured: 5.5 })
    expect((await save(userId, { speakingBand: 5.5 })).level).toMatchObject({ overall: 5.5, measured: 5.5 })
    expect(await balanceOf(userId)).toBe(150)
  })

  it('[learning-path-v2 AC35] a result between the measured and the learning band is suggested', async () => {
    const userId = await learnerAtMilestone({ speakingBand: 6 }, 6.5)
    await takeTest(userId, 5.5)
    const path = await paths().getMine(userId)
    expect(path).toMatchObject({ level: { overall: 6, measured: 5.5 }, levelHint: { suggested: 5.5 }, balance: 100 })
    expect(await save(userId, { speakingBand: 5.5 })).toMatchObject({ level: { overall: 5.5 }, levelHint: null })
  })

  it('[learning-path-v2 AC26] has the size of a full test, with questions of learned themes only (not an unstarted stage)', async () => {
    harness.reset()
    const learnedTheme = { id: String(oid()), name: 'Gia đình' }
    const unstartedTheme = { id: String(oid()), name: 'Du lịch' }
    harness.themes = [unstartedTheme, learnedTheme]
    for (let index = 0; index < 4; index++) harness.addUnit(1, { themeId: learnedTheme.id, questions: 4 })
    for (let index = 0; index < 4; index++) harness.addUnit(1, { themeId: unstartedTheme.id, questions: 4 })
    for (let index = 0; index < 6; index++)
      harness.addUnit(2, { questions: 5, themeId: index < 3 ? learnedTheme.id : unstartedTheme.id })
    const userId = await learnerAtMilestone({}, 5.5, [learnedTheme])

    const { mockTestId } = await startTest(userId)

    const { items } = (await MockTest.findById(mockTestId).lean())!
    const ofLearned = harness.units.filter((unit) => unit.themeId === learnedTheme.id).map((unit) => unit.id)
    expect(items.map((item) => item.part)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 3, 3, 3, 3])
    expect(items.slice(0, 9).every((item) => ofLearned.includes(String(item.question.topicId)))).toBe(true)
    expect(ofLearned).toContain(String(items[9].questionId))
  })

  describe('[learning-path-v2 AC28, AC29] another try in the same stage', () => {
    const PAID = { kind: 'milestone', acceptedPoints: 100 } as const
    const learnerWhoTried = async () => {
      const userId = await learnerAtMilestone()
      await takeTest(userId, 5)
      await paths().getMine(userId)
      return userId
    }

    it('costs a full mock test, charged once, and only at the price the learner saw', async () => {
      const userId = await learnerWhoTried()
      await expect(startTest(userId)).rejects.toMatchObject({ statusCode: 409 })
      await expect(startTest(userId, { ...PAID, acceptedPoints: 90 })).rejects.toMatchObject({ statusCode: 409 })
      expect(await CreditLog.countDocuments({ userId })).toBe(0)

      const [first, second] = await Promise.all([startTest(userId, PAID), startTest(userId, PAID)])
      expect(first).toEqual(second)
      expect(await startTest(userId, PAID)).toEqual(first)
      expect(await CreditLog.find({ userId }).lean()).toMatchObject([
        { type: 'minus', amount: 100, descriptionKey: 'credit_log.milestone_test_deduct' }
      ])
      expect(await balanceOf(userId)).toBe(0)

      await answerTest(userId, first.mockTestId, 0)
      await finishTest(first.mockTestId, 'COMPLETED', 5.5)
      expect(await paths().getMine(userId)).toMatchObject({ level: { overall: 5.5 }, balance: 50 })
    })

    it('creates nothing when the credits are not enough', async () => {
      const userId = await learnerWhoTried()
      await Account.updateOne({ _id: userId }, { $set: { balance: 99 } })
      const before = await MockTest.countDocuments()
      await expect(startTest(userId, PAID)).rejects.toMatchObject({ code: ERROR_CODES.INSUFFICIENT_BALANCE.code })
      expect(await MockTest.countDocuments()).toBe(before)
      expect((await paths().getMine(userId)).test).toMatchObject({ state: 'AVAILABLE', points: 100 })
    })

    it('[learning-path-v2 AC32] costs nothing after a paid one that ran out of time', async () => {
      const userId = await learnerWhoTried()
      const { mockTestId } = await startTest(userId, PAID)
      travelTo('2027-02-23', '09:00:00')
      expect(await startTest(userId, PAID)).toEqual({ mockTestId })
      travelTo('2027-02-23', '10:00:00')
      expect((await paths().getMine(userId)).test).toEqual({
        kind: 'milestone',
        state: 'AVAILABLE',
        mockTestId: null,
        points: 0
      })
      const again = await startTest(userId, { kind: 'milestone' })
      expect(again.mockTestId).not.toBe(mockTestId)
      travelTo('2027-02-25')
      expect((await paths().getMine(userId)).test).toMatchObject({ state: 'AVAILABLE', points: 0 })
      expect(await balanceOf(userId)).toBe(0)
    })
  })

  it('[learning-path-v2 AC32] an expired free one is not a try', async () => {
    const userId = await learnerAtMilestone()
    await startTest(userId)
    travelTo('2027-02-24')
    expect((await paths().getMine(userId)).test).toMatchObject({ kind: 'milestone', state: 'AVAILABLE', points: 0 })
  })

  it('[learning-path-v2 AC33] shows a test with answers to record again', async () => {
    const userId = await learnerAtMilestone()
    const { mockTestId } = await startTest(userId)
    await MockTest.updateOne({ _id: mockTestId }, { $set: { status: 'RETRY' } })
    travelTo('2027-03-01')
    expect((await paths().getMine(userId)).test).toMatchObject({ kind: 'milestone', state: 'RETRY', mockTestId })
  })

  it('[learning-path-v2 AC31] closes the test of a stage that has begun, with its reward and its report', async () => {
    const userId = await learnerAtMilestone()
    await finishSession(userId)
    const mockTestId = await takeTest(userId, 5)
    const path = await paths().getMine(userId)
    expect(path.step).toMatchObject({ number: 2, lastTestId: expect.not.stringMatching(mockTestId) })

    const next = await finishStage(userId)
    expect(next.step).toMatchObject({ number: 3, lastTestId: mockTestId })
    expect(await balanceOf(userId)).toBe(120)
    expect(await paths().getReport(userId, mockTestId)).toMatchObject({ stage: 2, points: 10 })
  })

  it('[AC28] a lower one keeps the learner in the milestone, costs credits in the same stage, and is free after one more stage', async () => {
    const userId = await learnerAtMilestone()
    await takeTest(userId, 4.5)
    const path = await paths().getMine(userId)
    expect(path).toMatchObject({ level: { overall: 5, source: 'ENTERED' }, balance: 100, news: [] })
    expect(path.journey!.milestones[0]).toMatchObject({ band: 5.5, state: 'CURRENT' })
    expect(path.test).toMatchObject({ kind: 'milestone', state: 'AVAILABLE', points: 100 })

    const next = await finishStage(userId, bands(5))
    expect(next.level!.stageScore).toBeLessThan(5.5)
    expect(next.test).toMatchObject({ kind: 'milestone', state: 'AVAILABLE', points: 0 })
  })

  it('[learning-path-v2 AC24, AC27, AC36] opens right after the first stage when its score reaches the band', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    const begun = await finishSession(userId, bands(5.5))
    expect(begun).toMatchObject({ test: { kind: 'placement' }, level: { practice: 5.5, stageScore: null } })
    expect(await finishStage(userId, bands(5.5))).toMatchObject({
      test: { kind: 'milestone', state: 'AVAILABLE', points: 0 },
      level: { stageScore: 5.5 },
      encouragement: null
    })
  })

  it('[AC9, AC40] one that failed in the first version can be taken again, and an open one is resumed', async () => {
    const userId = await learnerAtMilestone()
    const { mockTestId } = await startTest(userId)
    expect(await startTest(userId)).toEqual({ mockTestId })
    await finishTest(mockTestId, 'FAILED')
    expect((await paths().getMine(userId)).test).toMatchObject({ kind: 'milestone', state: 'AVAILABLE', points: 0 })
    expect((await startTest(userId)).mockTestId).not.toBe(mockTestId)
  })
})
