import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import type { LearningPathDto } from '~/modules/learning-path/learning-path.dto'
import { LearningStage } from '~/modules/learning-path/learning-stage.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { PathProgressService } from '~/modules/learning-path/path-progress.service'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTask,
  balanceOf,
  finishSession,
  finishStage,
  MONDAY,
  newLearner,
  paths,
  save,
  travelTo
} from './learning-path.fixtures'

const THEMES = ['Gia đình và bạn bè', 'Du lịch', 'Âm nhạc'].map((name) => ({ id: String(oid()), name }))

const fillThemes = () => {
  harness.themes = THEMES
  for (const { id: themeId } of THEMES) {
    for (let index = 0; index < 4; index++) harness.addUnit(1, { themeId, questions: 4 })
    for (let index = 0; index < 4; index++) harness.addUnit(2, { themeId, questions: 4 })
  }
}

const themeOf = ({ session }: LearningPathDto) =>
  new Set(session!.tasks.map(({ question }) => harness.units.find((unit) => unit.id === question!.unitId)!.themeId))

const SIX_DAYS = { speakingBand: 5, studyDays: [1, 2, 3, 4, 5, 6] }

/** Goes to the review session of a learner with 6 days, whose last answers of this band are from the days before. */
const learnerAtReview = async (overall: number) => {
  const userId = await newLearner()
  await save(userId, SIX_DAYS)
  for (let count = 0; count < 5; count++) await finishSession(userId, { overall })
  travelTo('2026-12-26')
  return { userId, path: await paths().getMine(userId) }
}

describe('stages of the path', () => {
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
    fillThemes()
  })
  afterEach(() => void vi.useRealTimers())

  it('[AC4, AC5, AC12] every question of the stage comes from its theme', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 5 })
    expect(path.step!.themes).toEqual([THEMES[0]])

    const spoken: string[] = []
    while (path.step!.sessionsDone < 5) {
      if (!path.session) {
        travelTo('2026-12-28')
        path = await paths().getMine(userId)
      }
      expect(themeOf(path)).toEqual(new Set([THEMES[0].id]))
      spoken.push(...path.session!.tasks.map((task) => task.question!.id))
      path = await finishSession(userId)
    }
    expect(new Set(spoken).size).toBe(spoken.length)
    expect(path.session).toMatchObject({ kind: 'MINI_TEST', number: 6, tasks: [], points: 0 })
  })

  it('[AC48] swaps a cue card together with its Part 3 questions, until none of the theme is left', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 5.5, pace: 'FAST' })
    while (path.session!.kind !== 'PART_2') path = await finishSession(userId)
    const { tasks } = path.session!
    expect(tasks.map(({ part }) => part)).toEqual([2, 3, 3])

    path = await paths().swapTask(userId, tasks[0].id)
    const card = path.session!.tasks[0].question!.unitId
    expect(card).not.toBe(tasks[0].question!.unitId)
    expect(path.session!.tasks.map(({ part, question }) => [part, question!.unitId])).toEqual([
      [2, card],
      [3, card],
      [3, card]
    ])
    expect(themeOf(path)).toEqual(new Set([THEMES[0].id]))

    harness.units = harness.units.filter((unit) => unit.id === card || unit.themeId !== THEMES[0].id)
    await expect(paths().swapTask(userId, path.session!.tasks[0].id)).rejects.toMatchObject({ statusCode: 409 })
  })

  it('[AC19, AC41, AC49] pays 10 credits for the sessions, and a skipped Mini test starts the next stage', async () => {
    const userId = await newLearner()
    const first = await save(userId, { speakingBand: 5 })
    const path = await finishStage(userId)

    expect(path).toMatchObject({ balance: 110, news: [{ type: 'STEP_DONE', points: 10 }] })
    expect(path.step).toMatchObject({ number: 2, sessionsDone: 0, sessionsPlanned: 6, themes: [THEMES[1]] })
    expect(path.week!.sessionsDone).toBe(3)
    const [stage, ...others] = await LearningStage.find({ userId }).lean()
    expect(others).toEqual([])
    expect(stage).toMatchObject({ number: 1, testId: null, report: null, themes: [{ name: THEMES[0].name }] })
    expect(first.step!.number).toBe(1)
  })

  it('[AC45] requests at the same time end a stage once and pay once', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 5, pace: 'LIGHT' })
    while (path.step!.sessionsDone < 4) {
      if (!path.session) {
        travelTo('2026-12-28')
        await paths().getMine(userId)
      }
      path = await finishSession(userId)
    }
    travelTo(path.session!.date)
    for (const task of path.session!.tasks) await answerTask(userId, task)
    const read = await Promise.all([1, 2, 3].map(() => paths().getMine(userId)))
    for (const item of read) expect(item).toMatchObject({ balance: 110, session: { kind: 'MINI_TEST' } })
    expect(await balanceOf(userId)).toBe(110)
    expect(await CreditLog.find({ userId }).lean()).toMatchObject([
      { amount: 10, refType: 'reward', descriptionKey: 'credit_log.step_reward' }
    ])

    const { id } = read[0].session!
    const results = await Promise.allSettled([1, 2].map(() => paths().finishSession(userId, id!)))
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true)
    expect(await LearningStage.countDocuments({ userId })).toBe(1)
    expect((await paths().getMine(userId)).step!.number).toBe(2)
    expect(await balanceOf(userId)).toBe(110)
  }, 20_000)

  it('[AC10, AC11] the next stage gives the weakest part a session more', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 5.5 })
    const count = (item: LearningPathDto) => item.step!.stops.filter((stop) => stop.kind === 'PART_3').length
    const before = count(path)
    while (path.step!.number === 1) {
      if (!path.session) {
        travelTo('2026-12-28')
        path = await paths().getMine(userId)
      }
      const isPart3 = path.session!.kind === 'PART_3'
      path = await finishSession(
        userId,
        isPart3 ? { overall: 4, fluency: 4, pronunciation: 4, lexical: 4, grammar: 3 } : {}
      )
    }
    expect(path.step!.focus).toEqual({ part: 3, criterion: 'grammar' })
    expect(count(path)).toBe(before + 1)
  })

  describe('review session', () => {
    it('[AC53] suggests learned questions, takes any number of repeats, and is closed by the learner', async () => {
      const { userId, path } = await learnerAtReview(4)
      expect(path.session).toMatchObject({ kind: 'REVIEW', number: 6 })
      const { tasks, id } = path.session!
      expect(tasks).toHaveLength(4)
      expect(tasks.every(({ type, first }) => type === 'REVIEW' && first?.result.overall === 4)).toBe(true)
      expect(tasks.filter((task) => task.part === 2).length).toBeLessThanOrEqual(1)

      await answerTask(userId, tasks[1], { overall: 5.5 })
      const repeated = await paths().getMine(userId)
      expect(repeated.session).toMatchObject({ id, kind: 'REVIEW' })
      expect(repeated.session!.tasks[1]).toMatchObject({
        done: true,
        result: { overall: 5.5 },
        first: { result: { overall: 4 } }
      })

      const closed = await paths().finishSession(userId, id!)
      expect(closed.step!.sessionsDone).toBe(6)
      expect(closed.session).toBeNull()
      await expect(paths().finishSession(userId, id!)).rejects.toMatchObject({ statusCode: 409 })
    })

    it('[AC53] suggests the questions of long ago when none is below the band, and is chosen again on another day', async () => {
      const { userId, path } = await learnerAtReview(6)
      const first = (await LearningWeek.findOne({ userId }).lean())!.sessions[0]
      expect(path.session!.tasks.map((task) => task.question!.id)).toEqual(
        first.tasks.map((task) => String(task.questionId))
      )

      const asked = path.session!.tasks.map((task) => task.question!.id)
      const other = harness.units[0].questions
        .concat(harness.units[1].questions, harness.units[2].questions)
        .find(({ questionId }) => !asked.includes(questionId))!
      await addAnswer(userId, new Date(), {
        questionId: other.questionId,
        summary: { overall: 3 }
      })
      travelTo('2026-12-27')
      expect((await paths().getMine(userId)).session!.tasks).toMatchObject([
        { type: 'REVIEW', first: { result: { overall: 3 } } }
      ])
    })

    it('an answer that is read on the next day still counts', async () => {
      const { userId, path } = await learnerAtReview(4)
      const { tasks } = path.session!
      await answerTask(userId, tasks[0], { overall: 5 })
      travelTo('2026-12-27')
      const { session } = await paths().getMine(userId)
      expect(session!.tasks.map((task) => [task.id, task.done])).toEqual(
        tasks.map((task, index) => [task.id, index === 0])
      )
    })

    it('[AC13] a session with questions cannot be closed by hand', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      await expect(paths().finishSession(userId, session!.id!)).rejects.toMatchObject({ statusCode: 409 })
    })
  })

  describe('list to review', () => {
    it('[AC52] shows 3 of the questions below the band with one thing to improve, and all of them in pages', async () => {
      const userId = await newLearner()
      const ask = (index: number) => harness.units[index].questions[0].questionId
      const day = new Date('2026-12-10T10:00:00+07:00')
      const ids: string[] = []
      for (const [index, overall] of [4.5, 3, 4, 3.5, 6].entries()) {
        ids.push(await addAnswer(userId, day, { questionId: ask(index), summary: { overall, grammar: 3 } }))
      }
      await addAnswer(userId, day, { questionId: oid(), summary: { overall: 1 } })
      await AttemptAnalysis.insertMany([
        {
          attemptId: ids[1],
          runs: 1,
          judgements: [{ source: 'LLM', grammar: { band: 3, limitations: ['Sai thì quá khứ'] } }]
        }
      ])

      const { review } = await save(userId, { speakingBand: 5 })
      expect(review.map((item) => item.band)).toEqual([3, 3.5, 4])
      expect(review[0]).toMatchObject({
        question: { id: ask(1), forecastQuestionId: harness.units[1].questions[0].linkId },
        improve: { criterion: 'grammar', text: 'Sai thì quá khứ' },
        attemptId: ids[1],
        spokenAt: day
      })
      const page = await paths().getReview(userId, { page: 2, limit: 3 })
      expect(page).toMatchObject({ data: [{ band: 4.5 }], meta: { total: 4, totalPages: 2, hasNext: false } })
    })
  })

  it('[AC50] the diary shows a moved session as started, and the stage goes on', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    const { session } = await finishSession(userId)
    await answerTask(userId, session!.tasks[0])
    travelTo('2026-12-28')
    await paths().getMine(userId)
    const { data } = await container.resolve(PathProgressService).getWeeks(userId, { page: 1, limit: 5 })
    expect(data.map((week) => week.sessions.map(({ kind, state }) => [kind, state]))).toEqual([
      [
        ['PART_2', 'STARTED'],
        ['PART_1', 'OPEN'],
        ['PART_2', 'OPEN']
      ],
      [
        ['PART_1', 'DONE'],
        ['PART_2', 'STARTED'],
        ['PART_1', 'MISSED']
      ]
    ])
    expect(await LearningWeek.countDocuments({ userId })).toBe(2)
  })
})
