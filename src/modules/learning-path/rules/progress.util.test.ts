import { describe, expect, it } from 'vitest'
import { answer, id, NOW, pathOf, session, task, TODAY, week } from '../../../../tests/support/learning-path'
import {
  closeWhenDone,
  countInMilestone,
  nextSession,
  recordAnswers,
  replaceSession,
  studiedMinutes
} from './progress.util'

const minutesLater = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

describe('answers of a session', () => {
  const questionId = id()
  const planned = session(TODAY, [task({ questionId }), task()])

  it('[AC15] gives a task the answer to its question that was sent after the session opened', () => {
    const spoken = answer(1, 5, { questionId, submittedAt: minutesLater(1) })
    const { tasks } = recordAnswers(planned, [answer(1, 7), spoken])
    expect(tasks[0]).toMatchObject({ attemptId: spoken.id, result: { overall: 5 }, doneAt: spoken.submittedAt })
    expect(tasks[1]).toEqual(planned.tasks[1])
  })

  it('[AC15] shows the newest result of a repeated question, and keeps the time it was done first', () => {
    const [first, again] = [1, 9].map((at) => answer(1, 5, { questionId, submittedAt: minutesLater(at) }))
    const { tasks } = recordAnswers(recordAnswers(planned, [first]), [again])
    expect(tasks[0]).toMatchObject({ attemptId: again.id, doneAt: first.submittedAt })
  })

  it('ignores an answer from before the session opened, or from the given day on', () => {
    const early = answer(1, 5, { questionId, submittedAt: minutesLater(-1) })
    const nextWeek = answer(1, 5, { questionId, submittedAt: new Date('2026-12-28T00:00:00+07:00') })
    expect(recordAnswers(planned, [early])).toEqual(planned)
    expect(recordAnswers(planned, [nextWeek], '2026-12-28')).toEqual(planned)
    expect(recordAnswers(planned, [nextWeek]).tasks[0].attemptId).toBe(nextWeek.id)
  })

  it('does not touch a session that is closed or not open yet', () => {
    const spoken = answer(1, 5, { questionId, submittedAt: minutesLater(1) })
    for (const change of [{ doneAt: NOW }, { builtAt: null }]) {
      const other = { ...planned, ...change }
      expect(recordAnswers(other, [spoken])).toBe(other)
    }
  })
})

describe('end of a session', () => {
  const tasks = [task({ doneAt: minutesLater(4) }), task({ doneAt: minutesLater(1) })]

  it('[AC13] is done with its last task, and the next one follows', () => {
    const [first, second] = [session(TODAY, tasks), session('2026-12-23', [task()])]
    const closed = closeWhenDone(first)
    expect(closed.doneAt).toEqual(minutesLater(4))
    expect(closeWhenDone(second).doneAt).toBeNull()
    expect(nextSession(replaceSession(week([first, second]), closed))).toBe(second)
  })

  it('[AC49, AC53] a review, a Mini test and a session without questions are never closed by themselves', () => {
    expect(closeWhenDone(session(TODAY, tasks, { kind: 'REVIEW' })).doneAt).toBeNull()
    expect(closeWhenDone(session(TODAY, [], { kind: 'MINI_TEST' })).doneAt).toBeNull()
    expect(closeWhenDone(session(TODAY, [])).doneAt).toBeNull()
  })

  it('counts the time that was really studied', () => {
    expect(studiedMinutes(session(TODAY, tasks), false)).toBe(30)
    expect(studiedMinutes(session(TODAY, tasks, { kind: 'REVIEW' }), false)).toBe(30)
    expect(studiedMinutes(session(TODAY, [task()], { kind: 'REVIEW' }), false)).toBe(0)
    const miniTest = session(TODAY, [], { kind: 'MINI_TEST' })
    expect([studiedMinutes(miniTest, true), studiedMinutes(miniTest, false)]).toEqual([30, 0])
  })

  it('adds a session to the milestone, when there is one', () => {
    const current = {
      band: 5.5,
      isMaintenance: false,
      startedAt: TODAY,
      triedInStep: null,
      minutesDone: 30,
      sessionsDone: 1
    }
    expect(countInMilestone(pathOf({ current }), 45)).toMatchObject({ minutesDone: 75, sessionsDone: 2 })
    expect(countInMilestone(pathOf(), 45)).toBeNull()
  })
})
