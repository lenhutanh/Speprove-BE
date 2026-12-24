import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { Account } from '~/modules/account/account.model'
import { CreditLog } from '~/modules/billing/wallet/credit-log.model'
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
      expect(path.week).toMatchObject({ startDate: MONDAY, endDate: '2026-12-27', sessionsPlanned: 3, focus: null })
      expect(path.session!.tasks.map((task) => task.type)).toEqual(['ANSWER', 'REDO', 'VOCAB', 'ANSWER', 'VOCAB'])
      expect(path.session!.points).toBe(30)
    })

    it('[AC20, AC34] a learner without credits still gets a path and can take the free test', async () => {
      const userId = await newLearner(0)
      const path = await save(userId, { speakingBand: 5 })

      expect(path).toMatchObject({ stage: 'ACTIVE', balance: 0 })
      expect(path.week).toMatchObject({ sessionsPlanned: 3 })
      expect(path.session!.tasks.map(({ part }) => part)).toContain(1)
      expect(await paths().startTest(userId)).toEqual({ mockTestId: expect.any(String) })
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

    it('[AC33] keeps the goal without a week when no forecast is published, and builds it later', async () => {
      const userId = await newLearner()
      harness.units = []
      expect(await save(userId, { speakingBand: 5 })).toMatchObject({ stage: 'ACTIVE', session: null, week: null })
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
    it('[AC37, AC38, AC46] five answers give the level, and the path follows by itself', async () => {
      const userId = await newLearner()
      const starter = await save(userId)
      expect(starter).toMatchObject({ stage: 'STARTER', level: null, journey: null })
      expect(starter.starter!.parts.map((part) => part.done)).toEqual([false, false, false, false, false])

      const second = await finishSession(userId, { overall: 5, fluency: 4.5 })
      expect(second.starter!.parts.filter((part) => part.done)).toHaveLength(2)
      expect(second.session!.order).toBe(2)
      await finishSession(userId, { overall: 5, fluency: 4.5 })
      const path = await finishSession(userId, { overall: 5, fluency: 4.5 })

      expect(path).toMatchObject({ stage: 'ACTIVE', starter: null, level: { source: 'SAMPLE' } })
      expect(path.week).toMatchObject({ startDate: '2026-12-25', focus: { criterion: 'fluency' } })
      expect(path.step).toMatchObject({ sessionsDone: 3, sessionsPlanned: 6 })
      expect(path.step!.stops.map((stop) => stop.session?.date ?? null)).toEqual([
        '2026-12-21',
        '2026-12-23',
        '2026-12-25',
        null,
        null,
        null
      ])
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
    it('[AC22, AC31] answers do the tasks, and a repeat is shown beside the first answer', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      const firstId = await answerTask(userId, session!.tasks[0], { overall: 5 })
      const secondId = await answerTask(userId, session!.tasks[1], { overall: 6 })

      const [answer, redo, words] = (await paths().getMine(userId)).session!.tasks
      expect(answer).toMatchObject({ done: true, attemptId: firstId, result: { overall: 5 }, first: null })
      expect(redo).toMatchObject({ done: true, attemptId: secondId, first: { attemptId: firstId } })
      expect(words.done).toBe(false)
    })

    it('[AC22] marks the task whose answer waits for its score, and not the repeat of the same question', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      const redo = session!.tasks.find((task) => task.type === 'REDO')!
      await addAnswer(userId, new Date(), { questionId: redo.question!.id, status: 'SCORING' })

      const { tasks } = (await paths().getMine(userId)).session!
      const sameQuestion = tasks.filter((task) => task.question?.id === redo.question!.id && task.type !== 'VOCAB')
      expect(sameQuestion.map(({ type, done, scoring }) => ({ type, done, scoring }))).toEqual([
        { type: 'ANSWER', done: false, scoring: true },
        { type: 'REDO', done: false, scoring: false }
      ])
    })

    it('[AC23, AC24] a missed session waits until the week ends, then one new week is built', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })

      travelTo('2026-12-27')
      expect((await paths().getMine(userId)).session).toMatchObject({ order: 1, date: session!.date })

      travelTo('2027-01-13')
      const later = await paths().getMine(userId)
      expect(later.week).toMatchObject({ startDate: '2027-01-11', sessionsDone: 0 })
      expect(later.session!.date).toBe('2027-01-11')
      expect(await LearningWeek.countDocuments({ userId })).toBe(2)
    })

    it('[AC24] counts an answer of last week that is read in the new one', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5, pace: 'LIGHT' })
      const [answer, redo, words] = session!.tasks
      await paths().completeTask(userId, words.id)
      await answerTask(userId, answer)
      await answerTask(userId, redo)

      travelTo('2026-12-28')
      const path = await paths().getMine(userId)
      expect(path.step!.sessionsDone).toBe(1)
      expect(path.week).toMatchObject({ startDate: '2026-12-28', sessionsDone: 0 })
    })

    it('replaces a question that was hidden after the week was built', async () => {
      const userId = await newLearner()
      const hidden = (await save(userId, { speakingBand: 5 })).session!.tasks[0].question!
      harness.catalog.delete(hidden.id)
      harness.units = harness.units.filter((unit) => unit.id !== hidden.unitId)

      const { session } = await paths().getMine(userId)
      expect(session!.tasks).toHaveLength(5)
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

      expect(session!.tasks).toHaveLength(5)
      expect(session!.tasks.map((task) => task.question!.id)).not.toContain(removed.id)
    })
  })

  describe('step and reward', () => {
    const readyForReward = async () => {
      const userId = await newLearner()
      await save(userId, { speakingBand: 5, pace: 'LIGHT' })
      for (let session = 0; session < 3; session++) await finishSession(userId)
      travelTo('2026-12-28')
      for (let session = 0; session < 2; session++) await finishSession(userId)

      const { session } = await paths().getMine(userId)
      travelTo(session!.date)
      for (const task of session!.tasks) if (task.type === 'VOCAB') await paths().completeTask(userId, task.id)
      for (const task of session!.tasks) if (task.type !== 'VOCAB') await answerTask(userId, task)
      return userId
    }

    it('[AC44, AC45, AC46] the sixth session gives 20 credits once, also for parallel requests', async () => {
      const userId = await readyForReward()
      const answers = await Promise.all([1, 2, 3].map(() => paths().getMine(userId)))

      expect(await balanceOf(userId)).toBe(120)
      const [reward, ...others] = await CreditLog.find({ userId }).lean()
      expect(others).toEqual([])
      expect(reward).toMatchObject({ amount: 20, refType: 'reward', descriptionKey: 'credit_log.step_reward' })
      for (const path of answers) {
        expect(path).toMatchObject({ balance: 120, step: { number: 2, sessionsDone: 0 } })
        expect(path.news).toMatchObject([{ key: String(reward.refId), type: 'STEP_DONE', points: 20 }])
      }
    }, 20_000)
  })

  describe('change of the goal', () => {
    it('[AC26] keeps the sessions with a finished task and builds the others again', async () => {
      const userId = await newLearner()
      const { session } = await save(userId, { speakingBand: 5 })
      await answerTask(userId, session!.tasks[0])

      const changed = await save(userId, { studyDays: [1, 2, 4, 6], pace: 'LIGHT', targetBand: 7 })
      expect(changed.session).toMatchObject({ order: 1, minutes: 30 })
      expect(changed.session!.tasks.map((task) => task.id)).toEqual(session!.tasks.map((task) => task.id))
      expect(changed.week!.days.map((day) => day.date)).toEqual([MONDAY, '2026-12-22', '2026-12-24', '2026-12-26'])
      expect(changed.step!.sessionsPlanned).toBe(8)
      expect(changed.journey!.milestones.at(-1)!.band).toBe(7)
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
      expect(await paths().getMine(userId)).toMatchObject({ stage: 'PAUSED', session: null, week: null })
      expect(await save(userId, { examDate: null })).toMatchObject({ stage: 'ACTIVE', tight: null })
      expect((await paths().getMine(userId)).session).not.toBeNull()
    })
  })

  describe('placement test', () => {
    it('[AC7, AC12] its result gives the level, and it cannot be taken again', async () => {
      const userId = await newLearner()
      await save(userId)
      const { mockTestId } = await paths().startTest(userId)
      expect(await paths().startTest(userId)).toEqual({ mockTestId })
      expect((await paths().getMine(userId)).test).toEqual({ kind: 'placement', state: 'IN_PROGRESS', mockTestId })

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
      await expect(paths().startTest(userId)).rejects.toMatchObject({ statusCode: 409 })
    })

    it('[AC7] replaces an entered band', async () => {
      const userId = await newLearner()
      await save(userId, { speakingBand: 7, targetBand: 8 })
      const { mockTestId } = await paths().startTest(userId)
      await answerTest(userId, mockTestId, 0)
      await finishTest(mockTestId, 'COMPLETED')
      const path = await paths().getMine(userId)
      expect(path.level).toMatchObject({ overall: 5.5, source: 'PLACEMENT' })
      expect(path.journey!.milestones[0]).toMatchObject({ band: 6, state: 'CURRENT' })
    })

    it('[AC9, AC10] offers another one after a failure or a silent test, at most 3 silent ones', async () => {
      const userId = await newLearner()
      await save(userId)
      const failed = await paths().startTest(userId)
      await finishTest(failed.mockTestId, 'FAILED')
      expect((await paths().getMine(userId)).test).toMatchObject({ state: 'FAILED', mockTestId: failed.mockTestId })

      for (let count = 1; count <= 3; count++) {
        const { mockTestId } = await paths().startTest(userId)
        await answerTest(userId, mockTestId, 6)
        await finishTest(mockTestId, 'COMPLETED')
        const { test, stage } = await paths().getMine(userId)
        expect(stage).toBe('STARTER')
        expect(test?.state).toBe(count < 3 ? 'SILENT' : undefined)
      }
      await expect(paths().startTest(userId)).rejects.toMatchObject({ statusCode: 409 })
      expect(await balanceOf(userId)).toBe(100)
    })

    it('[AC7] two clicks at the same time open one test', async () => {
      const userId = await newLearner()
      await save(userId)
      const [first, second] = await Promise.all([paths().startTest(userId), paths().startTest(userId)])
      expect(first).toEqual(second)
      expect(await MockTest.countDocuments()).toBe(1)
    })

    it('needs the survey first', async () => {
      await expect(paths().startTest(await newLearner())).rejects.toMatchObject({ statusCode: 409 })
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
