import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AttemptAnalysis } from '~/modules/assessment/analysis/attempt-analysis.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import type { LearningPathDto } from '~/modules/learning-path/learning-path.dto'
import { LearningStage } from '~/modules/learning-path/learning-stage.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { PathProgressService } from '~/modules/learning-path/path-progress.service'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import { addDays } from '~/modules/learning-path/rules/day.util'
import {
  answerTask,
  answerTest,
  balanceOf,
  finishSession,
  finishStage,
  finishTest,
  MONDAY,
  newLearner,
  paths,
  reachMiniTest,
  save,
  startTest,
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

/** Goes to the first review of a stage. The answers before it are from the three days before. */
const learnerAtReview = async (overall: number) => {
  const userId = await newLearner()
  await save(userId, SIX_DAYS)
  for (let count = 0; count < 3; count++) await finishSession(userId, { overall })
  travelTo('2026-12-24')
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
    while (path.session?.kind !== 'MINI_TEST') {
      if (!path.session) {
        travelTo(addDays(path.week!.endDate, 1))
        path = await paths().getMine(userId)
        continue
      }
      if (path.session.kind !== 'REVIEW') {
        expect(themeOf(path)).toEqual(new Set([THEMES[0].id]))
        spoken.push(...path.session.tasks.map((task) => task.question!.id))
      }
      path = await finishSession(userId)
    }
    expect(spoken).toHaveLength(17)
    expect(new Set(spoken).size).toBe(17)
    expect(path.session).toMatchObject({ kind: 'MINI_TEST', number: 10, tasks: [], points: 0 })
  })

  it('[AC48] names the topic of Part 1 and the cue card of Part 3, also of a finished session', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 5.5 })
    const nameOf = (unitId: string | null) => harness.units.find((unit) => unit.id === unitId)!.name
    const expectNames = ({ tasks }: NonNullable<LearningPathDto['session']>) => {
      for (const { part, question, unitName } of tasks) {
        expect(unitName).toBe(part === 2 ? null : nameOf(question!.unitId))
      }
    }
    expectNames(path.session!)
    while (path.session!.kind !== 'PART_3') path = await finishSession(userId)
    expectNames(path.session!)
    expectNames(path.step!.stops[0].session!)
  })

  it('[AC19, AC24, AC41] pays 10 credits for the sessions and 10 for the Mini test, which starts the next stage', async () => {
    const userId = await newLearner()
    const first = await save(userId, { speakingBand: 5 })
    const path = await finishStage(userId)

    expect(path).toMatchObject({ balance: 120, news: [{ type: 'STEP_DONE', points: 20 }] })
    expect(path.step).toMatchObject({ number: 2, sessionsDone: 0, sessionsPlanned: 10, themes: [THEMES[1]] })
    expect(path.week!.days.map(({ kind }) => kind)).toEqual(['MINI_TEST', 'PART_1', 'PART_2'])
    const [stage, ...others] = await LearningStage.find({ userId }).lean()
    expect(others).toEqual([])
    expect(stage).toMatchObject({ number: 1, report: { points: 10 }, themes: [{ name: THEMES[0].name }] })
    expect(first.step!.number).toBe(1)
  })

  it('[AC41, AC45] requests at the same time close a session once and pay once', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 5, pace: 'LIGHT' })
    while (path.step!.sessionsDone < 9 || !path.session) {
      if (path.session) path = await finishSession(userId)
      else {
        travelTo(addDays(path.week!.endDate, 1))
        path = await paths().getMine(userId)
      }
    }
    travelTo(path.session!.date)
    for (const task of path.session!.tasks) await answerTask(userId, task)
    const read = await Promise.all([1, 2, 3].map(() => paths().getMine(userId)))
    for (const item of read) expect(item).toMatchObject({ balance: 110, session: { kind: 'REVIEW' } })
    expect(await balanceOf(userId)).toBe(110)
    expect(await CreditLog.find({ userId }).lean()).toMatchObject([
      { amount: 10, refType: 'reward', descriptionKey: 'credit_log.step_reward' }
    ])

    const { id } = read[0].session!
    const results = await Promise.allSettled([1, 2].map(() => paths().finishSession(userId, id!)))
    expect(results.some((result) => result.status === 'fulfilled')).toBe(true)
    expect((await paths().getMine(userId)).step).toMatchObject({ number: 1, sessionsDone: 11 })
    expect(await balanceOf(userId)).toBe(110)
  }, 20_000)

  it('[AC9, AC10] from band 7.0 the next stage gives the weakest part a session more', async () => {
    const userId = await newLearner()
    let path = await save(userId, { speakingBand: 7, targetBand: 8 })
    const count = (item: LearningPathDto) => item.step!.stops.filter((stop) => stop.kind === 'PART_3').length
    const before = count(path)
    while (path.step!.number === 1) {
      if (!path.session) {
        travelTo(addDays(path.week!.endDate, 1))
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

  it('[AC60] a stage that is already planned keeps its plan, its open session and its rewards', async () => {
    const userId = await newLearner()
    const { session } = await save(userId, { speakingBand: 5 })
    const plan = ['PART_1', 'PART_3', 'REVIEW', 'PART_2', 'MINI_TEST']
    await LearningPath.updateOne({ userId }, { $set: { 'step.plan': plan, 'step.sessionsPlanned': plan.length } })

    const path = await paths().getMine(userId)
    expect(path.step!.stops.map((stop) => stop.kind)).toEqual(plan)
    expect(path.session).toEqual(session)

    const next = await finishStage(userId)
    expect(next).toMatchObject({ balance: 120, step: { number: 2, sessionsPlanned: 10 } })
  })

  describe('review session', () => {
    it('[AC53] suggests learned questions, takes any number of repeats, and is closed by the learner', async () => {
      const { userId, path } = await learnerAtReview(4)
      expect(path.session).toMatchObject({ kind: 'REVIEW', number: 4 })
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
      expect(closed.step!.sessionsDone).toBe(4)
      expect(closed.session).toMatchObject({ kind: 'PART_2', number: 5 })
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
      travelTo('2026-12-25')
      expect((await paths().getMine(userId)).session!.tasks).toMatchObject([
        { type: 'REVIEW', first: { result: { overall: 3 } } }
      ])
    })

    it('an answer that is read on the next day still counts', async () => {
      const { userId, path } = await learnerAtReview(4)
      const { tasks } = path.session!
      await answerTask(userId, tasks[0], { overall: 5 })
      travelTo('2026-12-25')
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
      expect((await save(userId, { speakingBand: 5 })).review).toEqual([])
      const ask = (index: number) => harness.units[index].questions[0].questionId
      const day = new Date(`${MONDAY}T10:00:00+07:00`)
      const ids: string[] = []
      for (const [index, overall] of [4.5, 3, 4, 3.5, 6].entries()) {
        ids.push(await addAnswer(userId, day, { questionId: ask(index), summary: { overall, grammar: 3 } }))
      }
      await addAnswer(userId, day, { questionId: oid(), summary: { overall: 1 } })
      await addAnswer(userId, new Date('2026-12-10T10:00:00+07:00'), {
        questionId: ask(5),
        summary: { overall: 1 }
      })
      await AttemptAnalysis.insertMany([
        {
          attemptId: ids[1],
          runs: 1,
          judgements: [{ source: 'LLM', grammar: { band: 3, limitations: ['Sai thì quá khứ'] } }]
        }
      ])
      expect((await paths().getMine(userId)).review).toEqual([])

      travelTo('2026-12-22')
      const { review } = await paths().getMine(userId)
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

    it('[AC52] a question that was repeated waits 3 days, and a new stage starts with an empty list', async () => {
      const { userId, path } = await learnerAtReview(4)
      const { id } = path.session!.tasks[0].question!
      await answerTask(userId, path.session!.tasks[0], { overall: 4.5 })
      const listed = async () => {
        const { data } = await paths().getReview(userId, { page: 1, limit: 50 })
        return data.map(({ question }) => question.id)
      }
      travelTo('2026-12-26')
      expect(await listed()).not.toContain(id)
      expect(await listed()).toHaveLength(7)
      travelTo('2026-12-27')
      expect(await listed()).toContain(id)

      const next = await finishStage(userId, { overall: 4 })
      travelTo(next.week!.endDate)
      expect(await listed()).toEqual([])
    })
  })

  it('[AC16] repeating a question of a finished session updates its score on the running stage road without mutating history', async () => {
    const userId = await newLearner()
    const first = await save(userId, { speakingBand: 5.5 })
    const tasks = first.session!.tasks
    for (const [index, task] of tasks.entries()) {
      await answerTask(userId, task, { overall: index === tasks.length - 1 ? 4.5 : 6 })
    }
    const closed = await paths().getMine(userId)
    expect(closed.step!.stops[0].session!.tasks.at(-1)!.result!.overall).toBe(4.5)

    const repeatedId = await answerTask(userId, tasks.at(-1)!, { overall: 6.5 })
    const updated = await paths().getMine(userId)
    expect(updated.step!.stops[0].session!.tasks.at(-1)).toMatchObject({
      attemptId: repeatedId,
      result: { overall: 6.5 },
      first: { result: { overall: 4.5 } }
    })
    // Diary keeps the original snapshot of that week
    const { data } = await container.resolve(PathProgressService).getWeeks(userId, { page: 1, limit: 5 })
    expect(data[0].sessions[0].tasks.at(-1)!.result!.overall).toBe(4.5)
  })

  it('[AC51] days away after finishing the previous stage do not leak into missed of the new stage', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5.5, studyDays: [1, 3, 5, 6] })
    const atMini = await reachMiniTest(userId, { overall: 5 })
    const { mockTestId } = await startTest(userId, { kind: 'mini' })
    travelTo(atMini.week!.endDate, '22:00:00')
    await answerTest(userId, mockTestId, 0, { overall: 5 })
    await finishTest(mockTestId, 'COMPLETED', 5)

    travelTo(addDays(atMini.week!.endDate, 15))
    await paths().getMine(userId)

    const stored = await LearningPath.findOne({ userId }).lean()
    expect(stored!.step).toMatchObject({ number: 2, sessionsDone: 0, missed: 0 })
  })

  it('[AC50] the diary shows a moved session as started, and the stage goes on', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    await finishSession(userId)
    const { session } = await finishSession(userId)
    await answerTask(userId, session!.tasks[0])
    travelTo('2026-12-28')
    await paths().getMine(userId)
    const { data } = await container.resolve(PathProgressService).getWeeks(userId, { page: 1, limit: 5 })
    expect(data.map((week) => week.sessions.map(({ kind, state }) => [kind, state]))).toEqual([
      [
        ['PART_3', 'STARTED'],
        ['REVIEW', 'OPEN'],
        ['PART_2', 'OPEN']
      ],
      [
        ['PART_1', 'DONE'],
        ['PART_2', 'DONE'],
        ['PART_3', 'STARTED']
      ]
    ])
    expect(await LearningWeek.countDocuments({ userId })).toBe(2)
  })
})
