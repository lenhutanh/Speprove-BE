import { describe, expect, it } from 'vitest'
import type { PathState } from '../learning-path.type'
import { replan } from './goal.util'
import { enteredLevel } from './level-test.util'
import { MON_WED_FRI, NOW, pathOf, stepOf } from '../../../../tests/support/learning-path'

const GOAL = { targetBand: 6.5, examDate: null }
const LATER = '2027-01-04'
const started = replan(pathOf(), {
  level: enteredLevel(5, NOW),
  goal: GOAL,
  schedule: MON_WED_FRI,
  today: '2026-12-23'
})
const inProgress: PathState = {
  ...started,
  current: { ...started.current!, minutesDone: 90, sessionsDone: 3 },
  step: stepOf(['PART_1', 'PART_2', 'PART_3', 'PART_1', 'PART_2', 'MINI_TEST'], { sessionsDone: 3 })
}
const change = (path: PathState, overrides: Partial<Parameters<typeof replan>[1]> = {}) =>
  replan(path, { level: path.level, goal: GOAL, schedule: MON_WED_FRI, today: LATER, ...overrides })

describe('building the path again', () => {
  it('[AC12, AC13] starts the path on the day the level is known', () => {
    expect(started).toMatchObject({ phase: 'ACTIVE', startDate: '2026-12-23', builtFor: GOAL })
    expect(started.milestones.map((milestone) => milestone.band)).toEqual([5.5, 6, 6.5])
    expect(started.current).toMatchObject({ band: 5.5, startedAt: '2026-12-23', minutesDone: 0, isMaintenance: false })
  })

  it('[AC37] stays a starter path without a level', () => {
    expect(change(pathOf(), { level: null })).toMatchObject({ phase: 'STARTER', milestones: [], current: null })
  })

  it('[AC20, AC26] a new target or schedule keeps the milestone, its study time, the start of the path and the stage', () => {
    const next = change(inProgress, {
      goal: { targetBand: 7, examDate: null },
      schedule: { studyDays: [1, 2, 3, 4], pace: 'FAST' }
    })
    expect(next.current).toEqual(inProgress.current)
    expect(next.startDate).toBe('2026-12-23')
    expect(next.milestones.map(({ band, weeks }) => [band, weeks])).toEqual([
      [5.5, 5],
      [6, 6],
      [6.5, 6],
      [7, 6]
    ])
    expect(next.step).toEqual(inProgress.step)
  })

  it('[AC26] another first milestone starts today with no study time', () => {
    const next = change(inProgress, { level: enteredLevel(6, NOW) })
    expect(next.current).toMatchObject({ band: 6.5, startedAt: LATER, minutesDone: 0 })
  })

  it('[AC26] keeps the passed milestones, and lists one again when the level is set below it', () => {
    const passed = { band: 5.5, weeks: 10, passedAt: NOW }
    const path = { ...inProgress, level: enteredLevel(5.5, NOW), milestones: [passed] }
    expect(change(path).milestones).toEqual([passed, expect.objectContaining({ band: 6 }), expect.anything()])
    expect(change(path, { level: enteredLevel(5, NOW) }).milestones.map(({ passedAt }) => passedAt)).toEqual([
      null,
      null,
      null
    ])
  })

  it('[AC13] goes on as maintenance when the target is not above the level', () => {
    const next = change(inProgress, { level: enteredLevel(7, NOW) })
    expect(next).toMatchObject({ phase: 'COMPLETED', milestones: [], current: { band: 7, isMaintenance: true } })
    expect(change(next, { goal: { targetBand: 7.5, examDate: null } })).toMatchObject({
      phase: 'ACTIVE',
      current: { band: 7.5, isMaintenance: false }
    })
  })
})
