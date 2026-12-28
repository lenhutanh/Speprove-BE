import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { LearningStage } from '~/modules/learning-path/learning-stage.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { addDays } from '~/modules/learning-path/rules/day.util'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import { addAnswer } from '../../support/attempts'
import {
  answerTest,
  balanceOf,
  fillForecast,
  finishTest,
  minutesLater,
  MONDAY,
  newLearner,
  paths,
  reachMiniTest,
  save,
  startTest,
  travelTo
} from './learning-path.fixtures'

const MINI = { kind: 'mini' } as const
const bands = (overall: number, grammar = overall) => ({
  overall,
  fluency: overall,
  pronunciation: overall,
  lexical: overall,
  grammar
})

const learnerAtMiniTest = async (goal: Parameters<typeof save>[1] = {}, practice: object = {}) => {
  const userId = await newLearner()
  await save(userId, { speakingBand: 5.5, ...goal })
  return { userId, path: await reachMiniTest(userId, practice) }
}

describe('Mini test of a stage [learning-path-v2]', () => {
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
  afterEach(() => void vi.useRealTimers())

  it('[AC22, AC23] is free, has 6 questions of the stage, and is resumed', async () => {
    const { userId, path } = await learnerAtMiniTest()
    expect(path.session).toMatchObject({
      kind: 'MINI_TEST',
      points: 0,
      test: { state: 'AVAILABLE', mockTestId: null, mock: null }
    })

    const { mockTestId } = await startTest(userId, MINI)
    expect(await startTest(userId, MINI)).toEqual({ mockTestId })
    expect((await paths().getMine(userId)).session!.test).toMatchObject({ state: 'IN_PROGRESS', mockTestId })

    const { items, type } = (await MockTest.findById(mockTestId).lean())!
    const learned = (await LearningWeek.find({ userId }).lean()).flatMap((week) =>
      week.sessions.flatMap((session) => session.tasks.map((task) => String(task.questionId)))
    )
    expect(type).toBe('mini')
    expect(items.map((item) => item.part)).toEqual([1, 1, 1, 2, 3, 3])
    expect(items.every((item) => learned.includes(String(item.questionId)))).toBe(true)
    expect(await CreditLog.countDocuments({ userId, type: 'minus' })).toBe(0)
  })

  it('[AC13, AC45] opens only with its session, and two clicks open one', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5.5 })
    await expect(startTest(userId, MINI)).rejects.toMatchObject({ statusCode: 409 })

    await reachMiniTest(userId)
    const [first, second] = await Promise.all([startTest(userId, MINI), startTest(userId, MINI)])
    expect(first).toEqual(second)
    expect(await MockTest.countDocuments({ userId, type: 'mini' })).toBe(1)
  })

  it('[AC10, AC23, AC24, AC41] ends the stage once, with 30% of the scores, a report and 10 credits', async () => {
    const { userId } = await learnerAtMiniTest({}, bands(6))
    const { mockTestId } = await startTest(userId, MINI)
    await answerTest(userId, mockTestId, 0, bands(5, 4))
    await finishTest(mockTestId, 'COMPLETED', 5)

    const read = await Promise.all([1, 2, 3].map(() => paths().getMine(userId)))
    for (const path of read) {
      expect(path).toMatchObject({ balance: 120, level: { overall: 5.5, measured: null } })
      expect(path.step).toMatchObject({
        number: 2,
        sessionsDone: 0,
        lastTestId: mockTestId,
        focus: { part: null, criterion: 'grammar' }
      })
    }
    expect(await LearningStage.countDocuments({ userId })).toBe(1)
    expect(await balanceOf(userId)).toBe(120)
    expect((await CreditLog.find({ userId }).sort({ _id: 1 }).lean()).map((row) => row.descriptionKey)).toEqual([
      'credit_log.step_reward',
      'credit_log.mini_test_reward'
    ])

    const report = await paths().getReport(userId, mockTestId)
    expect(report).toMatchObject({ stage: 1, points: 10, grown: null, weak: 'grammar' })
    expect(report.parts).toEqual([1, 2, 3].map((part) => ({ part, practice: 6, test: 4.75 })))
    await expect(paths().getReport(await newLearner(), mockTestId)).rejects.toMatchObject({ statusCode: 404 })
  })

  it('[AC23, AC49, AC54] one with too few words does not count, and it is taken again, not skipped', async () => {
    const { userId } = await learnerAtMiniTest()
    const first = await startTest(userId, MINI)
    await answerTest(userId, first.mockTestId, 3)
    await finishTest(first.mockTestId, 'COMPLETED')
    const silent = await paths().getMine(userId)
    expect(silent.session!.test).toMatchObject({ state: 'SILENT', mockTestId: first.mockTestId })
    expect(silent).toMatchObject({ balance: 110, step: { number: 1 } })
    await expect(paths().getReport(userId, first.mockTestId)).rejects.toMatchObject({ statusCode: 404 })

    const second = await startTest(userId, MINI)
    expect(second.mockTestId).not.toBe(first.mockTestId)
    await expect(paths().finishSession(userId, silent.session!.id!)).rejects.toMatchObject({ statusCode: 409 })
    expect((await paths().getMine(userId)).step!.number).toBe(1)

    await answerTest(userId, second.mockTestId, 0)
    await finishTest(second.mockTestId, 'COMPLETED')
    expect(await paths().getMine(userId)).toMatchObject({
      balance: 120,
      step: { number: 2, lastTestId: second.mockTestId }
    })
  })

  it('[AC54] a Mini test with an entire silent part (e.g. Part 2) does not count and gives no stage score', async () => {
    const { userId } = await learnerAtMiniTest({}, bands(6))
    const { mockTestId } = await startTest(userId, MINI)
    const { items } = (await MockTest.findById(mockTestId).lean())!
    for (const [index, { part, questionId }] of items.entries()) {
      minutesLater(1)
      await addAnswer(userId, new Date(), {
        part,
        questionId,
        mockTestId,
        order: index,
        kind: 'LEVEL_TEST',
        summary: { ...bands(part === 2 ? 1 : 5), transcriptPreview: part === 2 ? '' : 'I do' }
      })
    }
    await finishTest(mockTestId, 'COMPLETED')

    const silent = await paths().getMine(userId)
    expect(silent.session!.test).toMatchObject({ state: 'SILENT', mockTestId })
    expect(silent).toMatchObject({ balance: 110, step: { number: 1 } })
    expect(await LearningStage.countDocuments({ userId })).toBe(0)
  })

  it('[AC18] one that is finished on Sunday evening and read on Monday belongs to the old week', async () => {
    const { userId, path } = await learnerAtMiniTest()
    const { mockTestId } = await startTest(userId, MINI)
    travelTo(path.week!.endDate, '22:00:00')
    await answerTest(userId, mockTestId, 0)
    await finishTest(mockTestId, 'COMPLETED')

    travelTo(addDays(path.week!.endDate, 1))
    expect((await paths().getMine(userId)).step).toMatchObject({ number: 2, sessionsDone: 0 })
    const weeks = await LearningWeek.find({ userId }).sort({ startDate: -1 }).lean()
    expect(weeks[0].sessions.map((session) => session.kind)).not.toContain('MINI_TEST')
    expect(weeks[1].sessions.at(-1)).toMatchObject({ kind: 'MINI_TEST', doneAt: expect.any(Date) })
  })

  it('[AC18] one that is still open moves to the next week and goes on', async () => {
    const { userId, path } = await learnerAtMiniTest()
    const { mockTestId } = await startTest(userId, MINI)
    travelTo(addDays(path.week!.endDate, 1))
    const { session } = await paths().getMine(userId)
    expect(session).toMatchObject({ kind: 'MINI_TEST', test: { state: 'IN_PROGRESS', mockTestId } })
  })

  describe('[Q1] in the last 30 days before the exam', () => {
    const addMock = async (userId: string, type: string, wordless = 0) => {
      minutesLater(5)
      const [test] = await MockTest.insertMany([
        {
          userId,
          forecastId: oid(),
          voiceId: oid(),
          type,
          status: 'COMPLETED',
          finishedAt: new Date(),
          items: [1, 2].map((order) => ({
            order,
            part: 1,
            questionId: oid(),
            question: { content: 'Q?', part: 1 }
          })),
          result: { overall: 6 }
        }
      ])
      for (let index = 0; index < 2; index++) {
        const summary = { transcriptPreview: index < wordless ? '' : 'I do' }
        await addAnswer(userId, new Date(), { mockTestId: test._id, order: index, kind: 'MOCK_TEST', summary })
      }
      return String(test._id)
    }

    it('a full mock test takes the place of the Mini test, other mock tests and silent ones do not', async () => {
      const { userId, path } = await learnerAtMiniTest({ examDate: new Date('2027-01-15') })
      expect(path.session!.test!.mock).toEqual({ type: 'full_test', points: 100 })

      await addMock(userId, 'mock_p1')
      await addMock(userId, 'full_test', 1)
      expect((await paths().getMine(userId)).step!.number).toBe(1)

      const mockTestId = await addMock(userId, 'full_test')
      expect(await paths().getMine(userId)).toMatchObject({ balance: 120, step: { number: 2, lastTestId: mockTestId } })
    })

    it('is not possible earlier', async () => {
      const { userId } = await learnerAtMiniTest({ examDate: new Date('2027-06-15') })
      await addMock(userId, 'full_test')
      expect((await paths().getMine(userId)).step!.number).toBe(1)
    })
  })
})
