import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Account } from '~/modules/account/account.model'
import { LearningPath } from '~/modules/learning-path/learning-path.model'
import { LearningWeek } from '~/modules/learning-path/learning-week.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { addAnswer } from '../../support/attempts'
import { resetMongo, startMongo, stopMongo } from '../../support/mongo'
import { harness, oid, registerPracticeFakes } from '../../support/practice-harness'
import { seedPricing } from '../../support/pricing'
import {
  answerTask,
  answerTest,
  balanceOf,
  fillForecast,
  finishSession,
  finishTest,
  GOAL,
  minutesLater,
  MONDAY,
  newLearner,
  paths,
  save,
  startTest,
  travelTo
} from './learning-path.fixtures'

describe('sync of the learning path', () => {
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

  describe('start of the path', () => {
    it('[AC12, AC20, AC48] an entered band gives the path and a full first week at once', async () => {
      const userId = await newLearner()
      const path = await save(userId, { speakingBand: 5 })

      expect(path).toMatchObject({
        stage: 'ACTIVE',
        goal: GOAL,
        level: { overall: 5, source: 'ENTERED', from: null, to: null, criteria: null },
        starter: null,
        tight: null,
        balance: 100
      })
      expect(path.journey!.milestones.map(({ band, state }) => [band, state])).toEqual([
        [5.5, 'CURRENT'],
        [6, 'LATER'],
        [6.5, 'LATER']
      ])
      expect(path.week).toMatchObject({ startDate: MONDAY, endDate: '2026-12-27', sessionsPlanned: 3 })
      expect(path.week!.days.map(({ kind, state }) => [kind, state])).toEqual([
        ['PART_1', 'NEXT'],
        ['PART_2', 'WAITING'],
        ['PART_1', 'WAITING']
      ])
      expect(path.step).toMatchObject({ number: 1, sessionsPlanned: 6, rewards: { sessions: 10, test: 10 } })
      expect(path.session!.tasks.map(({ type, part }) => [type, part])).toEqual(Array(4).fill(['ANSWER', 1]))
      expect(path.session!.points).toBe(20)
    })

    it('[AC20, AC34] a learner without credits still gets a path and can take the free test', async () => {
      const userId = await newLearner(0)
      const path = await save(userId, { speakingBand: 5 })

      expect(path).toMatchObject({ stage: 'ACTIVE', balance: 0 })
      expect(path.week).toMatchObject({ sessionsPlanned: 3 })
      expect(path.session!.tasks.map(({ part }) => part)).toContain(1)
      expect(await startTest(userId)).toEqual({ mockTestId: expect.any(String) })
      expect(await balanceOf(userId)).toBe(0)
    })

    it('[AC4] saves the goal on the account with the path, and nothing when the path cannot be saved', async () => {
      const userId = await newLearner()
      vi.spyOn(LearningWeek, 'findOneAndUpdate').mockImplementationOnce(() => {
        throw new Error('down')
      })
      await expect(save(userId, { speakingBand: 5 })).rejects.toThrow('down')
      expect(await Account.findById(userId).lean()).toMatchObject({ targetBand: null, onboardedAt: null })
      expect(await LearningPath.countDocuments()).toBe(0)

      await save(userId, { speakingBand: 5 })
      expect(await Account.findById(userId).lean()).toMatchObject({ targetBand: 6.5, onboardedAt: expect.any(Date) })
    })

    it('[AC12] two requests at the same time give one path and one week', async () => {
      const userId = await newLearner()
      const [first, second] = await Promise.all([save(userId, { speakingBand: 5 }), save(userId, { speakingBand: 5 })])

      expect(await LearningPath.countDocuments()).toBe(1)
      expect(await LearningWeek.countDocuments()).toBe(1)
      expect(first.session!.tasks.map((task) => task.id)).toEqual(second.session!.tasks.map((task) => task.id))
    })

    it('[AC33] shows no session when no forecast is published, and opens it later', async () => {
      const userId = await newLearner()
      harness.units = []
      expect(await save(userId, { speakingBand: 5 })).toMatchObject({
        stage: 'ACTIVE',
        session: null,
        week: { sessionsDone: 0, sessionsPlanned: 3 }
      })
      fillForecast()
      expect((await paths().getMine(userId)).session).not.toBeNull()
    })

    it('reading again changes nothing', async () => {
      const userId = await newLearner()
      const path = await save(userId, { speakingBand: 5 })
      const before = await LearningPath.findOne({ userId }).lean()
      expect(await paths().getMine(userId)).toEqual(path)
      expect(await LearningPath.findOne({ userId }).lean()).toEqual(before)
    })
  })

  describe('starter week', () => {
    it('[AC37, AC38, learning-path-v2 AC44] five answers give the level, and the path follows by itself', async () => {
      const userId = await newLearner()
      const starter = await save(userId)
      expect(starter).toMatchObject({ stage: 'STARTER', level: null, journey: null, step: null })
      expect(starter.starter!.parts.map((part) => part.done)).toEqual([false, false, false, false, false])

      const second = await finishSession(userId, { overall: 5, fluency: 4.5 })
      expect(second.starter!.parts.filter((part) => part.done)).toHaveLength(2)
      expect(second.session!.order).toBe(2)
      await finishSession(userId, { overall: 5, fluency: 4.5 })
      const path = await finishSession(userId, { overall: 5, fluency: 4.5 })

      expect(path).toMatchObject({ stage: 'ACTIVE', starter: null, level: { source: 'SAMPLE' } })
      expect(path.week).toMatchObject({ startDate: '2026-12-25', focus: { criterion: 'fluency' } })
      // The starter sessions do not count in the first stage
      expect(path.step).toMatchObject({ number: 1, sessionsDone: 0, sessionsPlanned: 6 })
      expect(await LearningWeek.countDocuments({ userId })).toBe(2)
    })

    it('[AC37] an existing learner with a complete sample gets the path right after the survey', async () => {
      const userId = await newLearner()
      for (const part of [1, 1, 1, 2, 3]) await addAnswer(userId, new Date('2026-12-10T10:00:00+07:00'), { part })
      expect(await save(userId)).toMatchObject({ stage: 'ACTIVE', level: { overall: 6, source: 'SAMPLE' } })
    })

    it('[AC10, AC37] asks again for an answer without words', async () => {
      const userId = await newLearner()
      const { session } = await save(userId)
      await answerTask(userId, session!.tasks[0], { transcriptPreview: '' })

      const path = await paths().getMine(userId)
      expect(path.starter!.parts.some((part) => part.done)).toBe(false)
      const weeks = await LearningWeek.find({ userId }).lean()
      const open = weeks.flatMap((week) => week.sessions.flatMap(({ tasks }) => tasks.filter((task) => !task.doneAt)))
      expect(open.map((task) => task.part).sort()).toEqual([1, 1, 1, 2, 3])
    })

    it('stays stable when the forecast has no Part 3 question', async () => {
      const userId = await newLearner()
      harness.units = harness.units.filter((unit) => unit.part === 1)
      const first = await save(userId)
      expect(await paths().getMine(userId)).toEqual(first)
    })
  })

  describe('sessions', () => {
    it('[learning-path-v2 AC13, AC15] the next session opens when every question of this one is answered', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      const [first, ...others] = session!.tasks
      const attemptId = await answerTask(userId, first, { overall: 5 })

      const path = await paths().getMine(userId)
      expect(path.session!.id).toBe(session!.id)
      expect(path.session!.tasks[0]).toMatchObject({ done: true, attemptId, result: { overall: 5 }, first: null })

      for (const task of others) await answerTask(userId, task)
      const next = await paths().getMine(userId)
      expect(next.session).toMatchObject({ kind: 'PART_2', number: 2, order: 2 })
      expect(next.session!.tasks.map((task) => task.part)).toEqual([2, 3])
      expect(next.step).toMatchObject({
        sessionsDone: 1,
        stops: [{ state: 'DONE', session: { id: session!.id } }, {}, {}, {}, {}, {}]
      })
    })

    it('[learning-path-v2 AC16] suggests one question of the finished session, and never the same work twice', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      for (const [index, task] of session!.tasks.entries()) {
        await answerTask(userId, task, index === 2 ? { overall: 4.5, fluency: 4 } : {})
      }
      const { repeat } = await paths().getMine(userId)
      expect(repeat).toMatchObject({
        question: {
          id: session!.tasks[2].question!.id,
          forecastSlug: 'q1-2026',
          forecastQuestionId: expect.any(String)
        },
        band: 4.5,
        improve: { criterion: 'fluency', text: null }
      })

      await answerTask(userId, session!.tasks[2])
      expect((await paths().getMine(userId)).repeat).toBeNull()
    })

    it('[AC22] marks the question whose answer waits for its score', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      await addAnswer(userId, new Date(), { questionId: session!.tasks[1].question!.id, status: 'SCORING' })
      const { tasks } = (await paths().getMine(userId)).session!
      expect(tasks.map(({ done, scoring }) => [done, scoring])).toEqual([
        [false, false],
        [false, true],
        [false, false],
        [false, false]
      ])
    })

    it('[learning-path-v2 AC18] a session that was started moves to the next week with its answers', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      await answerTask(userId, session!.tasks[0])
      travelTo('2026-12-27')
      expect((await paths().getMine(userId)).session).toMatchObject({ order: 1, date: session!.date })

      travelTo('2026-12-28')
      const path = await paths().getMine(userId)
      expect(path.week).toMatchObject({ startDate: '2026-12-28', sessionsDone: 0, sessionsPlanned: 3 })
      expect(path.session).toMatchObject({ id: session!.id, date: '2026-12-28', number: 1 })
      expect(path.session!.tasks.map((task) => [task.id, task.done])).toEqual(
        session!.tasks.map((task, index) => [task.id, index === 0])
      )
      expect(path.week!.days.map((day) => day.kind)).toEqual(['PART_1', 'PART_2', 'PART_1'])
      expect(await LearningPath.findOne({ userId }).lean()).toMatchObject({ step: { missed: 3, sessionsDone: 0 } })
    })

    it('[learning-path-v2 AC18, AC51] builds one week after a long break, and counts the days that were missed', async () => {
      const userId = await newLearner()
      await save(userId, { speakingBand: 5 })
      travelTo('2027-01-13')
      const later = await paths().getMine(userId)
      expect(later.week).toMatchObject({ startDate: '2027-01-11', sessionsDone: 0 })
      expect(later.session!.date).toBe('2027-01-11')
      expect(await LearningWeek.countDocuments({ userId })).toBe(2)
      // 3 sessions of the first week, and the 6 study days of the two weeks without a visit
      expect(await LearningPath.findOne({ userId }).lean()).toMatchObject({ step: { missed: 9 } })
    })

    it('[AC24] counts a session of last week that is read in the new one', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5, pace: 'LIGHT' })
      for (const task of session!.tasks) await answerTask(userId, task)

      travelTo('2026-12-28')
      const path = await paths().getMine(userId)
      expect(path.step!.sessionsDone).toBe(1)
      expect(path.week).toMatchObject({ startDate: '2026-12-28', sessionsDone: 0 })
      const [, last] = await LearningWeek.find({ userId }).sort({ startDate: -1 }).lean()
      expect(last.sessions.map(({ doneAt }) => doneAt !== null)).toEqual([true, false, false])
      expect(await LearningPath.findOne({ userId }).lean()).toMatchObject({ step: { missed: 2 } })
    })

    it('replaces a question that was hidden after the week was built', async () => {
      const userId = await newLearner()
      const hidden = (await save(userId, { speakingBand: 5 })).session!.tasks[0].question!
      harness.catalog.delete(hidden.id)
      harness.units = harness.units.filter((unit) => unit.id !== hidden.unitId)

      const { session } = await paths().getMine(userId)
      expect(session!.tasks).toHaveLength(4)
      expect(session!.tasks.map((task) => task.question!.id)).not.toContain(hidden.id)
    })
  })

  describe('forecast changes', () => {
    it('replaces a question that was taken out of the forecast after the week was built', async () => {
      const userId = await newLearner()
      const removed = (await save(userId, { speakingBand: 5 })).session!.tasks[0].question!
      harness.removedLinks = [removed.forecastQuestionId!]
      harness.units = harness.units.filter((unit) => unit.id !== removed.unitId)

      const { session } = await paths().getMine(userId)

      expect(session!.tasks).toHaveLength(4)
      expect(session!.tasks.map((task) => task.question!.id)).not.toContain(removed.id)
    })
  })

  describe('change of the goal', () => {
    it('[AC26, learning-path-v2 AC20] keeps a session with an answer and puts the others on the new days', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      await answerTask(userId, session!.tasks[0])

      const changed = await save(userId, { studyDays: [1, 2, 4, 6], pace: 'LIGHT', targetBand: 7 })
      expect(changed.session).toMatchObject({ order: 1, minutes: 30 })
      expect(changed.session!.tasks.map((task) => task.id)).toEqual(session!.tasks.map((task) => task.id))
      expect(changed.week!.days.map((day) => day.date)).toEqual([MONDAY, '2026-12-22', '2026-12-24', '2026-12-26'])
      // The running stage keeps its size
      expect(changed.step!.sessionsPlanned).toBe(6)
      expect(changed.journey!.milestones.at(-1)!.band).toBe(7)
    })

    it('[learning-path-v2 AC20, AC30] gives a session without an answer the size of the new pace and band', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      const changed = await save(userId, { pace: 'FAST', speakingBand: 6.5 })
      expect(changed.session!.minutes).toBe(45)
      expect(changed.session!.tasks.length).toBeGreaterThan(session!.tasks.length)
    })

    it('[AC26] sees a target that was changed on the profile', async () => {
      const userId = await newLearner()
      await save(userId, { speakingBand: 5 })
      await Account.updateOne({ _id: userId }, { $set: { targetBand: 5.5 } })
      expect((await paths().getMine(userId)).journey!.milestones).toHaveLength(1)
    })

    it('[AC14, AC26] keeps what fits before the exam, and pauses when its day has passed', async () => {
      const userId = await newLearner()
      const examDate = new Date('2027-03-15T00:00:00.000Z')
      const tight = await save(userId, { speakingBand: 5, examDate })
      expect(tight).toMatchObject({ stage: 'ACTIVE', tight: { reachableBand: 5.5 } })
      expect(tight.journey!.milestones.map((milestone) => milestone.band)).toEqual([5.5])

      travelTo('2027-03-16')
      expect(await paths().getMine(userId)).toMatchObject({
        stage: 'PAUSED',
        session: null,
        week: null,
        tight: null
      })
      expect(await save(userId, { examDate: null })).toMatchObject({ stage: 'ACTIVE', tight: null })
      expect((await paths().getMine(userId)).session).not.toBeNull()
    })
  })

  describe('placement test', () => {
    it('[AC7, AC12] its result gives the level, and it cannot be taken again', async () => {
      const userId = await newLearner()
      await save(userId)
      const { mockTestId } = await startTest(userId)
      expect(await startTest(userId)).toEqual({ mockTestId })
      expect((await paths().getMine(userId)).test).toEqual({
        kind: 'placement',
        state: 'IN_PROGRESS',
        mockTestId,
        points: 0
      })

      await answerTest(userId, mockTestId, 0)
      // The sample is complete, but the open test is the better measure
      expect((await paths().getMine(userId)).stage).toBe('STARTER')
      await finishTest(mockTestId, 'COMPLETED')

      const path = await paths().getMine(userId)
      expect(path).toMatchObject({
        stage: 'ACTIVE',
        level: { overall: 5.5, source: 'PLACEMENT', from: 5.5, to: 6, criteria: { fluency: 5 } },
        test: null
      })
      await expect(startTest(userId)).rejects.toMatchObject({ statusCode: 409 })
    })

    it('[AC7] replaces an entered band', async () => {
      const userId = await newLearner()
      await save(userId, { speakingBand: 7, targetBand: 8 })
      const { mockTestId } = await startTest(userId)
      await answerTest(userId, mockTestId, 0)
      await finishTest(mockTestId, 'COMPLETED')
      const path = await paths().getMine(userId)
      expect(path.level).toMatchObject({ overall: 5.5, source: 'PLACEMENT' })
      expect(path.journey!.milestones[0]).toMatchObject({ band: 6, state: 'CURRENT' })
    })

    it('[AC9, AC10] offers another one after a test that failed in the first version or a silent one, at most 3 silent ones', async () => {
      const userId = await newLearner()
      await save(userId)
      const failed = await startTest(userId)
      await finishTest(failed.mockTestId, 'FAILED')
      expect((await paths().getMine(userId)).test).toMatchObject({ state: 'AVAILABLE', mockTestId: null })

      for (let count = 1; count <= 3; count++) {
        const { mockTestId } = await startTest(userId)
        await answerTest(userId, mockTestId, 6)
        await finishTest(mockTestId, 'COMPLETED')
        const { test, stage } = await paths().getMine(userId)
        expect(stage).toBe('STARTER')
        expect(test?.state).toBe(count < 3 ? 'SILENT' : undefined)
      }
      await expect(startTest(userId)).rejects.toMatchObject({ statusCode: 409 })
      expect(await balanceOf(userId)).toBe(100)
    })

    it('[AC7] two clicks at the same time open one test', async () => {
      const userId = await newLearner()
      await save(userId)
      const [first, second] = await Promise.all([startTest(userId), startTest(userId)])
      expect(first).toEqual(second)
      expect(await MockTest.countDocuments()).toBe(1)
    })

    it('needs the survey first', async () => {
      await expect(startTest(await newLearner())).rejects.toMatchObject({ statusCode: 409 })
    })
  })

  it('[AC49] suggests a band that is far from the entered one', async () => {
    const userId = await newLearner()
    await save(userId, { speakingBand: 5 })
    minutesLater(1)
    for (let index = 0; index < 10; index++) await addAnswer(userId, new Date(), { questionId: oid() })
    expect((await paths().getMine(userId)).levelHint).toEqual({ suggested: 6 })
    expect(await save(userId, { speakingBand: 6 })).toMatchObject({ levelHint: null, level: { overall: 6 } })
  })
})
