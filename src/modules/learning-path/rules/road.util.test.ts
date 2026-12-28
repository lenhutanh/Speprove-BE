import { describe, expect, it } from 'vitest'
import type { SessionKind } from '../learning-path.constants'
import { roadStops } from './road.util'
import { NOW, session, stepOf, task, TODAY, week } from '../../../../tests/support/learning-path'

const STUDY_DAYS = [1, 3, 5]
const PLAN: SessionKind[] = ['PART_1', 'PART_2', 'PART_3', 'PART_1', 'PART_2', 'MINI_TEST']
const open = (date: string) => session(date, [task()])
const done = (date: string) => session(date, [task({ doneAt: NOW })], { doneAt: NOW })
const road = (sessionsDone: number, sessions: ReturnType<typeof session>[], today = TODAY) =>
  roadStops({
    step: stepOf(PLAN, { sessionsDone }),
    week: sessions.length > 0 ? week(sessions) : null,
    studyDays: STUDY_DAYS,
    today
  })

describe('road of a stage', () => {
  it('[AC21] has one stop per session: done, next, and later with its day', () => {
    const stops = road(2, [done('2026-12-21'), done('2026-12-23'), open('2026-12-25')], '2026-12-25')
    expect(stops).toEqual([
      { number: 1, kind: 'PART_1', state: 'DONE', date: null },
      { number: 2, kind: 'PART_2', state: 'DONE', date: null },
      { number: 3, kind: 'PART_3', state: 'NEXT', date: '2026-12-25' },
      { number: 4, kind: 'PART_1', state: 'LATER', date: '2026-12-28' },
      { number: 5, kind: 'PART_2', state: 'LATER', date: '2026-12-30' },
      { number: 6, kind: 'MINI_TEST', state: 'LATER', date: '2027-01-01' }
    ])
  })

  it('[AC23] a missed session is next, and the sessions after it move to the study days that are left', () => {
    const stops = road(0, [open('2026-12-21'), open('2026-12-23'), open('2026-12-25')], '2026-12-24')
    expect(stops.map((stop) => stop.date)).toEqual([
      '2026-12-21',
      '2026-12-25',
      '2026-12-28',
      '2026-12-30',
      '2027-01-01',
      '2027-01-04'
    ])
  })

  it('goes on in the next week when this week is finished, and without a week', () => {
    const finished = road(3, [done('2026-12-21'), done('2026-12-23'), done('2026-12-25')], '2026-12-23')
    expect(finished[3]).toEqual({ number: 4, kind: 'PART_1', state: 'NEXT', date: '2026-12-28' })
    expect(road(0, [])[0]).toEqual({ number: 1, kind: 'PART_1', state: 'NEXT', date: '2026-12-23' })
  })
})
