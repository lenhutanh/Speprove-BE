import { describe, expect, it } from 'vitest'
import type { Pace } from '../learning-path.constants'
import type { CurrentMilestone, PathState } from '../learning-path.type'
import { bandsBeforeExam, milestoneOffer, listMilestones, weeksToGainHalfBand } from './milestone.util'
import { answer, MON_WED_FRI, NOW, pathOf, stepOf } from '../../../../tests/support/learning-path'

const TODAY = '2026-12-21'
const current = (startedAt = TODAY): CurrentMilestone => ({
  band: 5.5,
  isMaintenance: false,
  startedAt,
  triedInStep: null,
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

  it('[AC13] never plans less than 4 weeks', () => {
    expect(weeksToGainHalfBand(4, { studyDays: [1, 2, 3, 4, 5, 6, 7], pace: 'FAST' })).toBe(4)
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
  const FREE = { isPaid: false }
  const inMilestone = (changes: Partial<CurrentMilestone> = {}) =>
    pathOf({
      phase: 'ACTIVE',
      milestones: listMilestones(5, 6.5, MON_WED_FRI),
      current: { ...current(), minutesDone: 450, ...changes },
      step: stepOf(['PART_1'])
    })
  const LAST_WEEK = '2027-02-22'

  it('[AC25] opens in the last planned week, when half of the study time is done', () => {
    expect(milestoneOffer(inMilestone(), [], LAST_WEEK)).toEqual(FREE)
    expect(milestoneOffer(inMilestone(), [], '2027-02-21')).toBeNull()
    expect(milestoneOffer(inMilestone({ minutesDone: 449 }), [], LAST_WEEK)).toBeNull()
    expect(milestoneOffer(inMilestone({ minutesDone: 449 }), [], '2027-06-01')).toBeNull()
  })

  it('[AC25] follows a new pace', () => {
    const fast = { ...inMilestone(), pace: 'FAST' as Pace, milestones: [{ band: 5.5, weeks: 7, passedAt: null }] }
    expect(milestoneOffer(fast, [], '2027-02-01')).toBeNull()
    expect(milestoneOffer({ ...fast, current: { ...fast.current!, minutesDone: 495 } }, [], '2027-02-01')).toEqual(FREE)
  })

  it('[AC28] after a test that did not pass, costs credits in the same stage and is free in the next one', () => {
    const tried = (number: number) => ({
      ...inMilestone({ triedInStep: 3 }),
      step: stepOf(['PART_1'], { number })
    })
    expect(milestoneOffer(tried(3), [], LAST_WEEK)).toEqual({ isPaid: true })
    expect(milestoneOffer(tried(4), [], TODAY)).toEqual(FREE)
  })

  describe('early', () => {
    const answers = (bands: [number, number, number], count = 2) =>
      bands.flatMap((band, index) => Array.from({ length: count }, () => answer(index + 1, band)))
    const inStage = (number: number, overrides: Partial<PathState> = {}) => ({
      ...inMilestone({ minutesDone: 0 }),
      step: stepOf(['PART_1'], { number }),
      ...overrides
    })

    it('[AC27] opens after the first stage when the average of the three parts reaches the band', () => {
      expect(milestoneOffer(inStage(2), answers([5, 5.5, 6]), TODAY)).toEqual(FREE)
      expect(milestoneOffer(inStage(2), answers([5, 5.5, 5.5]), TODAY)).toBeNull()
      expect(milestoneOffer(inStage(1), answers([6, 6, 6]), TODAY)).toBeNull()
    })

    it('[AC27] needs 2 questions of each part, spoken in this stage or the one before', () => {
      expect(milestoneOffer(inStage(2), answers([6, 6, 6], 1), TODAY)).toBeNull()
      const later = stepOf(['PART_1'], { number: 2, scoresFrom: new Date(NOW.getTime() + 1) })
      expect(milestoneOffer(inStage(2, { step: later }), answers([6, 6, 6]), TODAY)).toBeNull()
    })

    it('[AC27] waits for one stage after the last test', () => {
      expect(milestoneOffer(inStage(3, { lastTestStep: 3 }), answers([6, 6, 6]), TODAY)).toBeNull()
      expect(milestoneOffer(inStage(4, { lastTestStep: 3 }), answers([6, 6, 6]), TODAY)).toEqual(FREE)
    })
  })

  it('[AC13] has no test for a maintenance milestone or without a level', () => {
    expect(milestoneOffer(inMilestone({ isMaintenance: true }), [], LAST_WEEK)).toBeNull()
    expect(milestoneOffer(pathOf(), [], LAST_WEEK)).toBeNull()
  })
})
