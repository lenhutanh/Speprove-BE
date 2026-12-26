import { container } from 'tsyringe'
import { vi } from 'vitest'
import { vietnamDate } from '~/core/utils/period.util'
import { addDays } from '~/modules/learning-path/rules/day.util'
import type { SaveGoalBodyType, StartTestBodyType } from '~/modules/learning-path/learning-path.type'
import { LearningPathService } from '~/modules/learning-path/learning-path.service'
import { PathTestService } from '~/modules/learning-path/path-test.service'
import type { LearningPathDto, PathTaskDto } from '~/modules/learning-path/learning-path.dto'
import { Account } from '~/modules/account/account.model'
import { MockTest } from '~/modules/practice/mock-test/mock-test.model'
import { createAccount } from '../billing/billing.fixtures'
import { addAnswer } from '../../support/attempts'
import { harness } from '../../support/practice-harness'

export const MONDAY = '2026-12-21'
export const GOAL: SaveGoalBodyType = { targetBand: 6.5, examDate: null, studyDays: [1, 3, 5], pace: 'NORMAL' }

export const paths = () => container.resolve(LearningPathService)
type Start = Partial<StartTestBodyType>
export const startTest = (userId: string, body: Start = {}) =>
  container.resolve(PathTestService).start(userId, { acceptedPoints: 0, ...body })
export const newLearner = async (balance = 100) => String((await createAccount(balance))._id)

export const save = (userId: string, overrides: Partial<SaveGoalBodyType> = {}) =>
  paths().saveGoal(userId, { ...GOAL, ...overrides })
export const balanceOf = async (userId: string) => (await Account.findById(userId).lean())!.balance

/** Moves the clock to a time of a day in Vietnam. */
export const travelTo = (day: string, time = '09:00:00') =>
  vi.useFakeTimers({ now: new Date(`${day}T${time}+07:00`), toFake: ['Date'] })

export const minutesLater = (minutes: number) => vi.setSystemTime(Date.now() + minutes * 60_000)

export const fillForecast = () => {
  for (let index = 0; index < 8; index++) harness.addUnit(1)
  for (let index = 0; index < 12; index++) harness.addUnit(2)
}

export const answerTask = async (userId: string, { part, question }: PathTaskDto, summary: object = {}) => {
  minutesLater(1)
  return await addAnswer(userId, new Date(), {
    part,
    questionId: question!.id,
    question: { part, ...(part === 1 ? { topicId: question!.unitId } : { topicId: null, parentId: question!.unitId }) },
    summary
  })
}

export const bands = (overall: number) => ({
  overall,
  fluency: overall,
  pronunciation: overall,
  lexical: overall,
  grammar: overall
})

/** Does the session that is shown, on its day. A review is closed without a repeat. */
export const finishSession = async (userId: string, summary: object = {}): Promise<LearningPathDto> => {
  const { session } = await paths().getMine(userId)
  if (vietnamDate(new Date()) < session!.date) travelTo(session!.date)
  const path = await paths().getMine(userId)
  if (path.session!.kind === 'REVIEW') return await paths().finishSession(userId, path.session!.id!)
  if (path.session!.kind === 'MINI_TEST') {
    const { mockTestId } = await startTest(userId, { kind: 'mini' })
    await answerTest(userId, mockTestId, 0, summary)
    // The scores come a little later than the last answer
    minutesLater(1)
    await finishTest(mockTestId, 'COMPLETED')
    return await paths().getMine(userId)
  }
  for (const task of path.session!.tasks) if (!task.done) await answerTask(userId, task, summary)
  return await paths().getMine(userId)
}

export const finishTest = async (mockTestId: string, status: 'COMPLETED' | 'FAILED', overall = 5.5) => {
  const bands = { overall, average: overall, fluency: 5, pronunciation: 6, lexical: 5.5, grammar: 5.5 }
  const result = status === 'COMPLETED' ? { ...bands, confidence: 0.8, estimated: false, byPart: [] } : undefined
  await MockTest.updateOne({ _id: mockTestId }, { $set: { status, finishedAt: new Date(), ...(result && { result }) } })
}

export const answerTest = async (userId: string, mockTestId: string, wordless: number, summary: object = {}) => {
  const { items } = (await MockTest.findById(mockTestId).lean())!
  for (const [index, { part, questionId }] of items.entries()) {
    minutesLater(1)
    await addAnswer(userId, new Date(), {
      part,
      questionId,
      mockTestId,
      order: index,
      kind: 'LEVEL_TEST',
      summary: { ...summary, transcriptPreview: index < wordless ? '' : 'I do' }
    })
  }
}

/** Goes on to the last session of the stage: the Mini test. */
export const reachMiniTest = async (userId: string, summary: object = {}): Promise<LearningPathDto> => {
  let path = await paths().getMine(userId)
  while (path.session?.kind !== 'MINI_TEST') {
    if (!path.session) travelTo(addDays(path.week!.endDate, 1))
    path = path.session ? await finishSession(userId, summary) : await paths().getMine(userId)
  }
  return path
}

/** Finishes sessions, going on in the next week when one is over, until the next stage begins. */
export const finishStage = async (userId: string, summary: object = {}): Promise<LearningPathDto> => {
  let path = await paths().getMine(userId)
  const { number } = path.step!
  while (path.step!.number === number) {
    if (!path.session) {
      travelTo(addDays(path.week!.endDate, 1))
      path = await paths().getMine(userId)
    }
    path = await finishSession(userId, summary)
  }
  return path
}
