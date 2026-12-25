import { describe, expect, it } from 'vitest'
import type { SessionKind } from '../learning-path.constants'
import type { PathSession } from '../learning-path.type'
import {
  choiceOf,
  fullCatalog,
  NOW,
  PRICES,
  session,
  stepOf,
  task,
  TODAY
} from '../../../../tests/support/learning-path'
import { totalPrice } from './task.util'
import {
  answeredSessions,
  buildStarterSessions,
  daysWithoutVisit,
  layOutSessions,
  missingSampleParts
} from './week.util'

const DATES = { startDate: TODAY, today: TODAY }
const PLAN: SessionKind[] = ['PART_1', 'PART_2', 'PART_3', 'PART_1', 'PART_2', 'MINI_TEST']
const tasksOf = (sessions: PathSession[]) => sessions.flatMap((item) => item.tasks)

const layOut = (overrides: Partial<Parameters<typeof layOutSessions>[0]> = {}) =>
  layOutSessions({ ...DATES, sessions: [], step: stepOf(PLAN), studyDays: [1, 3, 5], minutes: 30, ...overrides })
const placesOf = (sessions: PathSession[]) => sessions.map(({ kind, number, date }) => [kind, number, date])

describe('sessions of a week', () => {
  it('[AC18] takes the next sessions of the stage, one for each study day, without questions yet', () => {
    const sessions = layOut()
    expect(placesOf(sessions)).toEqual([
      ['PART_1', 1, '2026-12-21'],
      ['PART_2', 2, '2026-12-23'],
      ['PART_3', 3, '2026-12-25']
    ])
    expect(sessions.every((item) => item.builtAt === null && item.tasks.length === 0)).toBe(true)
    expect(sessions.map((item) => item.order)).toEqual([1, 2, 3])
  })

  it('[AC18] stops at the end of the stage', () => {
    expect(placesOf(layOut({ step: stepOf(PLAN, { sessionsDone: 4 }) }))).toEqual([
      ['PART_2', 5, '2026-12-21'],
      ['MINI_TEST', 6, '2026-12-23']
    ])
  })

  it('[AC18] a session that was opened before keeps its questions and comes first', () => {
    const open = session('2026-12-16', [task()], { kind: 'PART_2', number: 2 })
    const sessions = layOut({ sessions: [open], step: stepOf(PLAN, { sessionsDone: 1 }) })
    expect(sessions[0]).toMatchObject({ id: open.id, tasks: open.tasks, builtAt: open.builtAt, date: '2026-12-21' })
    expect(placesOf(sessions.slice(1))).toEqual([
      ['PART_3', 3, '2026-12-23'],
      ['PART_1', 4, '2026-12-25']
    ])
  })

  it('[AC20] keeps what is done when the study days change, and uses the coming days first', () => {
    const done = session('2026-12-21', [task({ doneAt: NOW })], { doneAt: NOW })
    const step = stepOf(PLAN, { sessionsDone: 1 })
    const sessions = layOut({ sessions: [done], step, studyDays: [2, 4, 6, 7], today: '2026-12-22' })
    expect(sessions.map((item) => item.date)).toEqual(['2026-12-21', '2026-12-22', '2026-12-24', '2026-12-26'])
    expect(sessions[0]).toEqual({ ...done, order: 1 })
  })

  it('[AC18] uses the missed days when not enough study days are left in the week', () => {
    expect(layOut({ today: '2026-12-25' }).map((item) => item.date)).toEqual(['2026-12-21', '2026-12-23', '2026-12-25'])
  })

  it('[AC19] the next stage takes the study days that are left', () => {
    const done = session('2026-12-21', [], { kind: 'MINI_TEST', doneAt: NOW, number: 6 })
    expect(placesOf(layOut({ sessions: [done] }))).toEqual([
      ['MINI_TEST', 6, '2026-12-21'],
      ['PART_1', 1, '2026-12-23'],
      ['PART_2', 2, '2026-12-25']
    ])
  })

  it('[AC7] never has more than 5 sessions with new questions, and leaves the other days free', () => {
    const plan = Array.from({ length: 8 }, (): SessionKind => 'PART_1')
    const studyDays = [1, 2, 3, 4, 5, 6, 7]
    expect(layOut({ step: stepOf(plan), studyDays })).toHaveLength(5)
    const withReview: SessionKind[] = ['PART_1', 'PART_1', 'PART_1', 'REVIEW', 'PART_1', 'PART_1', 'REVIEW', 'PART_1']
    expect(layOut({ step: stepOf(withReview), studyDays })).toHaveLength(7)
  })

  it('[AC51] counts the study days of the weeks between two visits', () => {
    expect(daysWithoutVisit('2026-12-21', '2026-12-28', [1, 3, 5])).toBe(0)
    expect(daysWithoutVisit('2026-12-21', '2027-01-11', [1, 3, 5])).toBe(6)
  })
})

describe('starter week', () => {
  const starter = (missing: (1 | 2 | 3)[], studyDays = [1, 3, 5], kept: PathSession[] = []) =>
    buildStarterSessions({ ...DATES, now: NOW, studyDays, missing, kept, choice: choiceOf(fullCatalog()) })
  const partsOf = (sessions: PathSession[]) => sessions.map((item) => item.tasks.map((entry) => entry.part))

  it('spreads the level sample over the study days, for 45 credits', () => {
    const sessions = starter([1, 1, 1, 2, 3])
    expect(partsOf(sessions)).toEqual([[1, 1], [1, 2], [3]])
    expect(tasksOf(sessions).every((item) => item.type === 'ANSWER')).toBe(true)
    expect(new Set(tasksOf(sessions).map((item) => item.questionId)).size).toBe(5)
    expect(new Set(tasksOf(sessions).map((item) => item.unitId)).size).toBe(2)
    expect(totalPrice(tasksOf(sessions), PRICES)).toBe(45)
    expect(partsOf(starter([1, 1, 1, 2, 3], [1, 2, 3, 4, 5, 6]))).toEqual([[1], [1], [1], [2], [3]])
  })

  it('asks only what is missing', () => {
    expect(missingSampleParts([])).toEqual([1, 1, 1, 2, 3])
    expect(missingSampleParts([3, 1, 1, 1, 1])).toEqual([2])
    expect(partsOf(starter([1, 3]))).toEqual([[1], [3]])
  })

  it('keeps the answered questions and asks the rest again', () => {
    const answered = task({ doneAt: NOW })
    const first = session(TODAY, [answered, task()])
    const kept = answeredSessions([first, session('2026-12-23', [task()])], NOW)
    expect(kept).toEqual([{ ...first, tasks: [answered], doneAt: NOW }])
    expect(starter([2, 3], [1, 3, 5], kept).map((item) => item.date)).toEqual([
      '2026-12-21',
      '2026-12-23',
      '2026-12-25'
    ])
  })
})
