import { describe, expect, it } from 'vitest'
import { answer, id, NOW, pathOf, session, task, TODAY, week } from '../../../../tests/support/learning-path'
import {
  applyResults,
  closeSessions,
  completeTask,
  countSessions,
  finishSteps,
  newlyDone,
  newStep,
  nextSession
} from './progress.util'

const minutesLater = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

describe('tasks', () => {
  const questionId = id()
  const planned = () =>
    week([
      session(TODAY, [task({ questionId }), task({ questionId, type: 'REDO' }), task({ type: 'VOCAB', questionId })])
    ])

  it('[AC22] gives the answers to a question to its ANSWER, then to its REDO, in time order', () => {
    const [first, second] = [
      answer(1, 5, { questionId, submittedAt: minutesLater(1) }),
      answer(1, 6, { questionId, submittedAt: minutesLater(5) })
    ]
    const tasks = applyResults(planned(), [second, first], []).sessions[0].tasks

    expect(tasks.map((item) => item.attemptId)).toEqual([first.id, second.id, null])
    expect(tasks[0]).toMatchObject({ result: { overall: 5 }, doneAt: first.submittedAt })
  })

  it('[AC22] uses an answer once, and running it again changes nothing', () => {
    const answers = [answer(1, 5, { questionId, submittedAt: minutesLater(1) })]
    const once = applyResults(planned(), answers, [])
    expect(applyResults(once, answers, [])).toEqual(once)
    expect(once.sessions[0].tasks[1].doneAt).toBeNull()
  })

  it('[AC22] ignores other questions, answers from before the task and answers after the week', () => {
    const answers = [
      answer(1, 5),
      answer(1, 5, { questionId, submittedAt: minutesLater(-1) }),
      answer(1, 5, { questionId, submittedAt: new Date('2026-12-28T00:00:00+07:00') })
    ]
    const source = planned()
    expect(applyResults(source, answers, [])).toEqual(source)
  })

  it('[AC22] a completed mock test of the right type does the MOCK task', () => {
    const source = week([session(TODAY, [task({ type: 'MOCK', questionId: null, mockType: 'mock_p2' })])])
    const test = (type: 'mock_p1' | 'mock_p2', finishedAt: Date) => ({ id: id(), type, overall: 6, finishedAt })
    const right = test('mock_p2', minutesLater(3))
    const { tasks } = applyResults(source, [], [test('mock_p1', minutesLater(1)), right]).sessions[0]
    expect(tasks[0]).toMatchObject({ mockTestId: right.id, doneAt: right.finishedAt })
  })

  it('[AC22] marks a vocabulary task once', () => {
    const source = week([session(TODAY, [task({ type: 'VOCAB', id: 'words' })])])
    const done = completeTask(source, 'words', NOW)
    expect(done.sessions[0].tasks[0].doneAt).toEqual(NOW)
    expect(completeTask(done, 'words', minutesLater(9))).toEqual(done)
  })
})

describe('sessions and steps', () => {
  it('[AC22, AC23] closes a session when all its tasks are done, and shows the next open one', () => {
    const [done, open] = [
      session(TODAY, [task({ doneAt: minutesLater(1) }), task({ doneAt: minutesLater(4) })]),
      session('2026-12-23', [task({ doneAt: NOW }), task()])
    ]
    const before = week([done, open])
    const after = closeSessions(before)

    expect(after.sessions.map((item) => item.doneAt)).toEqual([minutesLater(4), null])
    expect(nextSession(after)?.date).toBe('2026-12-23')
    expect(newlyDone(before, after)).toHaveLength(1)
    expect(newlyDone(after, closeSessions(after))).toEqual([])
  })

  it('[AC46] a step has the sessions of 2 weeks, and extra sessions go into the next one', () => {
    const path = pathOf({ step: { ...newStep(1, [1, 3, 5]), sessionsDone: 5 } })
    expect(path.step.sessionsPlanned).toBe(6)
    expect(finishSteps(path, NOW)).toEqual({ path, finished: [] })

    const { path: next, finished } = finishSteps({ ...path, step: { ...path.step, sessionsDone: 7 } }, NOW)
    expect(finished).toHaveLength(1)
    expect(next.step).toMatchObject({ number: 2, sessionsPlanned: 6, sessionsDone: 1 })
    expect(next.step.id).not.toBe(path.step.id)
    expect(next.news).toEqual([{ key: path.step.id, type: 'STEP_DONE', points: 20, at: NOW, passed: null }])
  })

  it('[AC26, AC46] a finished session counts for the step and for the time of the milestone', () => {
    const current = {
      band: 5.5,
      isMaintenance: false,
      startedAt: TODAY,
      waitFrom: null,
      minutesDone: 30,
      sessionsDone: 1
    }
    const path = countSessions(pathOf({ current }), [session(TODAY, []), session(TODAY, [], { minutes: 45 })])
    expect(path.current).toMatchObject({ minutesDone: 105, sessionsDone: 3 })
    expect(path.step.sessionsDone).toBe(2)
    expect(countSessions(pathOf(), [session(TODAY, [])]).current).toBeNull()
  })
})
