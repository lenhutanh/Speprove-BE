import { describe, expect, it } from 'vitest'
import type { Pace } from '../learning-path.constants'
import type { CurrentMilestone } from '../learning-path.type'
import {
  bandsBeforeExam,
  isMilestoneTestOpen,
  listMilestones,
  weeksToGainHalfBand,
  weeksToWait
} from './milestone.util'
import { answer, MON_WED_FRI, NOW, pathOf } from '../../../../tests/support/learning-path'

const TODAY = '2026-12-21'
const current = (startedAt = TODAY): CurrentMilestone => ({
  band: 5.5,
  isMaintenance: false,
  startedAt,
  waitFrom: null,
  minutesDone: 0,
  sessionsDone: 0
})

describe('milestones', () => {
  it.each<[number, number, number, number]>([
    [4, 20, 10, 7],
    [5, 20, 10, 7],
    [5.5, 23, 12, 8],
    [6.5, 23, 12, 8],
    [7, 40, 20, 14],
    [8.5, 40, 20, 14]
  ])('[AC13] from %s it takes %s, %s or %s weeks with 3 days a week', (band, light, normal, fast) => {
    const weeks = (pace: Pace) => weeksToGainHalfBand(band, { studyDays: [1, 3, 5], pace })
    expect([weeks('LIGHT'), weeks('NORMAL'), weeks('FAST')]).toEqual([light, normal, fast])
  })

  it('[AC13] never plans less than 4 weeks, and the wait is half of the plan, also at least 4', () => {
    expect(weeksToGainHalfBand(4, { studyDays: [1, 2, 3, 4, 5, 6, 7], pace: 'FAST' })).toBe(4)
    expect([weeksToWait(20), weeksToWait(23), weeksToWait(7)]).toEqual([10, 12, 4])
  })

  it('[AC13] has one milestone per half band, and none when the target is reached', () => {
    expect(listMilestones(5, 6.5, MON_WED_FRI)).toEqual([
      { band: 5.5, weeks: 10, passedAt: null },
      { band: 6, weeks: 12, passedAt: null },
      { band: 6.5, weeks: 12, passedAt: null }
    ])
    expect(listMilestones(7, 6.5, MON_WED_FRI)).toEqual([])
  })

  it('[AC14] names the bands that fit before the exam', () => {
    const milestones = listMilestones(5, 6.5, MON_WED_FRI)
    const fit = (examDate: string | null, today = TODAY, startedAt = TODAY) =>
      bandsBeforeExam({ milestones, current: current(startedAt) }, examDate, today)

    expect(fit(null)).toEqual([5.5, 6, 6.5])
    expect(fit('2027-12-01')).toEqual([5.5, 6, 6.5])
    expect(fit('2027-05-24')).toEqual([5.5, 6])
    expect(fit('2027-05-23')).toEqual([5.5])
    expect(fit('2027-01-10')).toEqual([])
    // A milestone that takes longer than planned moves the ones after it
    expect(fit('2027-05-24', '2027-03-15')).toEqual([5.5])
  })
})

describe('opening of the milestone test', () => {
  // 10 weeks of 3 sessions of 30 minutes: half of the study time is 450 minutes
  const inMilestone = (changes: Partial<CurrentMilestone> = {}) =>
    pathOf({
      phase: 'ACTIVE',
      milestones: listMilestones(5, 6.5, MON_WED_FRI),
      current: { ...current(), minutesDone: 450, ...changes }
    })
  const LAST_WEEK = '2027-02-22'

  it('[AC25] opens in the last planned week, when half of the study time is done', () => {
    expect(isMilestoneTestOpen(inMilestone(), [], LAST_WEEK)).toBe(true)
    expect(isMilestoneTestOpen(inMilestone(), [], '2027-02-21')).toBe(false)
    expect(isMilestoneTestOpen(inMilestone({ minutesDone: 449 }), [], LAST_WEEK)).toBe(false)
    expect(isMilestoneTestOpen(inMilestone({ minutesDone: 449 }), [], '2027-06-01')).toBe(false)
  })

  it('[AC25] follows a new pace', () => {
    const fast = { ...inMilestone(), pace: 'FAST' as Pace, milestones: [{ band: 5.5, weeks: 7, passedAt: null }] }
    expect(isMilestoneTestOpen(fast, [], '2027-02-01')).toBe(false)
    expect(isMilestoneTestOpen({ ...fast, current: { ...fast.current!, minutesDone: 495 } }, [], '2027-02-01')).toBe(
      true
    )
  })

  it('[AC41] opens again after half of the planned weeks, counted from a lower result', () => {
    const waiting = (minutesDone: number) => inMilestone({ waitFrom: '2027-03-01', minutesDone })
    expect(isMilestoneTestOpen(waiting(240), [], '2027-04-05')).toBe(true)
    expect(isMilestoneTestOpen(waiting(240), [], '2027-04-04')).toBe(false)
    expect(isMilestoneTestOpen(waiting(210), [], '2027-04-05')).toBe(false)
  })

  describe('early', () => {
    const answers = (band: number, count = 10) => Array.from({ length: count }, () => answer(1, band))
    const tested = {
      id: 'a',
      kind: 'placement',
      outcome: 'COUNTED',
      at: new Date('2027-01-04T09:00:00+07:00')
    } as const

    it('[AC39] opens after 4 weeks when the last 10 answers reach the band', () => {
      const path = inMilestone({ minutesDone: 0 })
      expect(isMilestoneTestOpen(path, answers(5.5), '2027-01-18')).toBe(true)
      expect(isMilestoneTestOpen(path, answers(5.5), '2027-01-17')).toBe(false)
      expect(isMilestoneTestOpen(path, answers(5), '2027-01-18')).toBe(false)
      expect(isMilestoneTestOpen(path, answers(5.5, 9), '2027-01-18')).toBe(false)
    })

    it('[AC39] counts the weeks and the answers from the last test', () => {
      const path = { ...inMilestone({ minutesDone: 0 }), lastTest: tested }
      const later = answers(6).map((item) => ({ ...item, submittedAt: new Date('2027-01-05T09:00:00+07:00') }))
      expect(isMilestoneTestOpen(path, later, '2027-02-01')).toBe(true)
      expect(isMilestoneTestOpen(path, later, '2027-01-31')).toBe(false)
      expect(isMilestoneTestOpen(path, answers(6), '2027-02-01')).toBe(false)
    })

    it('[AC39] leaves out the answers before the milestone began', () => {
      const path = inMilestone({ minutesDone: 0, startedAt: '2026-12-22' })
      expect(NOW < new Date('2026-12-22')).toBe(true)
      expect(isMilestoneTestOpen(path, answers(6), '2027-01-19')).toBe(false)
    })
  })

  it('[AC13] has no test for a maintenance milestone or without a level', () => {
    expect(isMilestoneTestOpen(inMilestone({ isMaintenance: true }), [], LAST_WEEK)).toBe(false)
    expect(isMilestoneTestOpen(pathOf(), [], LAST_WEEK)).toBe(false)
  })
})
