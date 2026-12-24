import { container } from 'tsyringe'
import { vi } from 'vitest'
import { vietnamDate } from '~/core/utils/period.util'
import type { SaveGoalBodyType } from '~/modules/learning-path/learning-path.type'
import { LearningPathService } from '~/modules/learning-path/learning-path.service'
import type { LearningPathDto, PathTaskDto } from '~/modules/learning-path/learning-path.dto'
import { createAccount } from '../billing/billing.fixtures'
import { addAnswer } from '../../support/attempts'
import { harness } from '../../support/practice-harness'

export const MONDAY = '2026-12-21'
export const GOAL: SaveGoalBodyType = { targetBand: 6.5, examDate: null, studyDays: [1, 3, 5], pace: 'NORMAL' }

export const paths = () => container.resolve(LearningPathService)
export const newLearner = async (balance = 100) => String((await createAccount(balance))._id)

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

/** Does every task of the session that is shown, on its day. */
export const finishSession = async (userId: string, summary: object = {}): Promise<LearningPathDto> => {
  const { session } = await paths().getMine(userId)
  if (vietnamDate(new Date()) < session!.date) travelTo(session!.date)
  let path = await paths().getMine(userId)
  for (const task of session!.tasks) {
    if (task.type === 'VOCAB') path = await paths().completeTask(userId, task.id)
    else await answerTask(userId, task, summary)
  }
  path = await paths().getMine(userId)
  return path
}
