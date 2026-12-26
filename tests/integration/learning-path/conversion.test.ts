import { container } from 'tsyringe'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { PathProgressService } from '~/modules/learning-path/path-progress.service'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTask,
  balanceOf,
  fillForecast,
  finishStage,
  MONDAY,
  newLearner,
  paths,
  travelTo
} from './learning-path.fixtures'

const at = (day: string) => new Date(`${day}T09:00:00+07:00`)
const RESULT = { overall: 5, fluency: 5, pronunciation: 5, lexical: 5, grammar: 5 }

/** The documents as the first version wrote them: without a plan, kinds of session or their ids. */
const task = (type: string, unit = 0, done = false, part = 1) => {
  const { id: unitId, questions } = harness.units.filter((item) => item.part === (part === 1 ? 1 : 2))[unit]
  const question = questions.find((item) => item.part === part)!
  return {
    id: String(oid()),
    type,
    part,
    unitId,
    questionId: question.questionId,
    forecastQuestionId: question.linkId,
    forecastSlug: 'q1-2026',
    content: question.content,
    wordCount: 2,
    mockType: null,
    attemptId: done && type !== 'VOCAB' ? oid() : null,
    mockTestId: null,
    result: done && type !== 'VOCAB' ? RESULT : null,
    doneAt: done ? at(MONDAY) : null
  }
}
const session = (order: number, date: string, tasks: ReturnType<typeof task>[], isDone = false) => ({
  order,
  date,
  minutes: 30,
  builtAt: at(MONDAY),
  doneAt: isDone ? at(MONDAY) : null,
  tasks
})

const saveOldPath = async (path: object, week: object) => {
  const userId = await newLearner()
  const dates = { createdAt: at(MONDAY), updatedAt: at(MONDAY) }
  const _id = (await LearningPath.create({ userId, ...DEFAULTS }))._id
  await LearningPath.collection.replaceOne(
    { _id },
    {
      userId: (await LearningPath.findById(_id).lean())!.userId,
      ...DEFAULTS,
      revision: 7,
      step: { id: oid(), number: 3, sessionsPlanned: 6, sessionsDone: 2 },
      ...dates,
      ...path
    }
  )
  const weekId = (await LearningWeek.create({ userId, kind: 'PATH', startDate: MONDAY, sessions: [] }))._id
  await LearningWeek.collection.replaceOne(
    { _id: weekId },
    {
      userId: (await LearningWeek.findById(weekId).lean())!.userId,
      kind: 'PATH',
      startDate: MONDAY,
      band: 5.5,
      focus: { criterion: 'fluency', part: 1, average: 5 },
      ...dates,
      ...week
    }
  )
  return userId
}

const DEFAULTS = {
  studyDays: [1, 3, 5],
  pace: 'NORMAL',
  phase: 'ACTIVE',
  builtFor: { targetBand: 6.5, examDate: null },
  level: { ...RESULT, average: null, source: 'ENTERED', at: at(MONDAY) },
  startDate: MONDAY,
  milestones: [5.5, 6, 6.5].map((band) => ({ band, weeks: 10, passedAt: null })),
  current: {
    band: 5.5,
    isMaintenance: false,
    startedAt: MONDAY,
    waitFrom: null as string | null,
    minutesDone: 60,
    sessionsDone: 2
  },
  activeTestId: null,
  lastTest: null,
  placementDone: false,
  silentTests: 0,
  rewardedBands: [],
  news: []
}

const storedPath = async (userId: string) => (await LearningPath.findOne({ userId }).lean())!

describe('paths of the first version', () => {
  beforeAll(async () => {
    registerPracticeFakes()
    await startMongo()
  })
  afterAll(stopMongo)
  beforeEach(async () => {
    travelTo('2026-12-25')
    await resetMongo()
    await seedPricing()
    harness.reset()
    fillForecast()
  })
  afterEach(() => void vi.useRealTimers())

  const doneTasks = () => [task('ANSWER', 0, true), task('REDO', 0, true), task('VOCAB', 0, true)]

  it('[AC43] an open session with an answer goes on without its words and repeats', async () => {
    const answered = task('ANSWER', 2, true)
    const open = task('ANSWER', 0, false, 2)
    const userId = await saveOldPath(
      {},
      {
        sessions: [
          session(1, MONDAY, doneTasks(), true),
          session(2, '2026-12-23', doneTasks(), true),
          session(3, '2026-12-25', [answered, task('REDO', 2), task('VOCAB', 2), open, task('VOCAB', 0, false, 2)])
        ]
      }
    )
    const path = await paths().getMine(userId)
    expect(path.session).toMatchObject({ kind: 'MIXED', date: '2026-12-25' })
    expect(path.session!.tasks.map((item) => [item.id, item.done])).toEqual([
      [answered.id, true],
      [open.id, false]
    ])
    expect(path.step).toMatchObject({
      number: 3,
      sessionsDone: 2,
      sessionsPlanned: 6,
      themes: [],
      rewards: { sessions: 20, test: 0 }
    })
    expect(path.step!.stops.map((stop) => stop.kind)).toEqual(['MIXED', 'MIXED', 'MIXED', 'PART_1', 'PART_2', 'PART_3'])

    await answerTask(userId, path.session!.tasks[1])
    expect((await paths().getMine(userId)).step!.sessionsDone).toBe(3)
  })

  it('[AC43, AC41] an open session without an answer is chosen again, and the stage pays its 20 credits', async () => {
    const userId = await saveOldPath(
      {},
      {
        sessions: [
          session(1, MONDAY, doneTasks(), true),
          session(2, '2026-12-23', doneTasks(), true),
          session(3, '2026-12-25', [task('ANSWER', 2), task('REDO', 2), task('VOCAB', 2, true)])
        ]
      }
    )
    const { id: stepId } = (await storedPath(userId)).step!
    const path = await paths().getMine(userId)
    expect(path.session!.kind).toBe('PART_1')
    expect(path.session!.tasks.map((item) => item.type)).toEqual(Array(4).fill('ANSWER'))

    const next = await finishStage(userId)
    expect(next).toMatchObject({ balance: 120, step: { number: 4, sessionsDone: 0 }, news: [{ points: 20 }] })
    // [AC60] The next stage has the new size, and one that ended without a Mini test has no score
    const kinds = next.step!.stops.map((stop) => stop.kind)
    const count = (kind: string) => kinds.filter((item) => item === kind).length
    expect(['PART_1', 'PART_2', 'PART_3', 'REVIEW', 'MINI_TEST'].map(count)).toEqual([2, 3, 2, 2, 1])
    expect(kinds.at(-1)).toBe('MINI_TEST')
    expect(next).toMatchObject({ level: { stageScore: null }, step: { lastTestId: null }, test: { kind: 'placement' } })
    expect(await CreditLog.find({ userId }).lean()).toMatchObject([{ amount: 20, refId: stepId }])
    expect(await balanceOf(userId)).toBe(120)
  })

  it('[AC43] an answer that was sent before the first visit still counts in the open session', async () => {
    const tasks = [task('ANSWER', 2), task('REDO', 2)]
    const userId = await saveOldPath(
      { step: { id: oid(), number: 1, sessionsPlanned: 6, sessionsDone: 0 } },
      { sessions: [session(1, MONDAY, tasks)] }
    )
    await answerTask(userId, { part: 1, question: { id: tasks[0].questionId, unitId: tasks[0].unitId } } as never)
    const path = await paths().getMine(userId)
    expect(path.step!.sessionsDone).toBe(1)
    expect(path.week!.sessionsDone).toBe(1)
  })

  it('[AC34, AC43] takes the measured band from the tests that counted, and the wait becomes one stage', async () => {
    const userId = await saveOldPath(
      { current: { ...DEFAULTS.current, waitFrom: '2026-12-22' } },
      { sessions: [session(1, MONDAY, [task('ANSWER')])] }
    )
    const byPart: unknown[] = []
    const items = [{ part: 1, questionId: oid(), order: 0, question: { content: 'Question?', part: 1 } }]
    const chosen = { voiceId: oid(), forecastId: oid() }
    const test = (overall: number, type = 'placement') => ({
      userId,
      ...chosen,
      type,
      status: 'COMPLETED',
      pointsCost: 0,
      isPaid: false,
      items,
      finishedAt: at(MONDAY),
      result: { ...RESULT, overall, average: overall, confidence: 1, estimated: false, byPart }
    })
    await MockTest.insertMany([test(5.5), test(4.5, 'milestone'), test(8, 'mock_p1')])

    await paths().getMine(userId)
    const path = await storedPath(userId)
    expect(path).toMatchObject({ measuredBand: 5.5, current: { triedInStep: 3, minutesDone: 60 }, themeRound: 1 })
    expect(path.current).not.toHaveProperty('waitFrom')
  })

  it('[AC43, AC44] a starter path has no stage until the level is known', async () => {
    const tasks = [task('ANSWER', 0, true), task('ANSWER', 1)]
    const userId = await saveOldPath(
      { phase: 'STARTER', level: null, milestones: [], current: null },
      { kind: 'STARTER', focus: null, band: null, sessions: [session(1, MONDAY, tasks)] }
    )
    expect(await paths().getMine(userId)).toMatchObject({ stage: 'STARTER', step: null })
    expect((await storedPath(userId)).step).toBeNull()
  })

  it('[AC43] old weeks with words and repeats can still be read', async () => {
    const userId = await saveOldPath(
      {},
      { sessions: [session(1, MONDAY, doneTasks(), true), session(2, '2026-12-23', doneTasks(), true)] }
    )
    travelTo('2027-01-04')
    const { data } = await container.resolve(PathProgressService).getWeeks(userId, { page: 1, limit: 5 })
    const old = data.at(-1)!
    expect(old).toMatchObject({ startDate: MONDAY, focus: { criterion: 'fluency', part: 1 } })
    expect(old.sessions[0]).toMatchObject({ kind: 'MIXED', state: 'DONE' })
    expect(old.sessions[0].tasks.map((item) => [item.type, item.first !== null])).toEqual([
      ['ANSWER', false],
      ['REDO', true],
      ['VOCAB', false]
    ])
  })
})
