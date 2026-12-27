import { describe, expect, it } from 'vitest'
import type { Pace } from '../learning-path.constants'
import type { CurrentMilestone, PathState } from '../learning-path.type'
import { bandsBeforeExam, milestoneOffer, listMilestones, weeksToGainHalfBand } from './milestone.util'
import { MON_WED_FRI, pathOf, stepOf } from '../../../../tests/support/learning-path'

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
  const FREE = { isPaid: false }
  const PAID = { isPaid: true }
  /** In stage 3, on the way to 5.5. */
  const path = (overrides: Partial<PathState> = {}, milestone: Partial<CurrentMilestone> = {}) =>
    pathOf({
      phase: 'ACTIVE',
      milestones: listMilestones(5, 6.5, MON_WED_FRI),
      current: { ...current(), ...milestone },
      step: stepOf(['PART_1'], { number: 3 }),
      ...overrides
    })
  const stage = (number: number, score: number | null) => ({ number, score, testId: 'a'.repeat(24) })

  it('[AC27] opens early as soon as one finished stage reaches the milestone', () => {
    expect(milestoneOffer(path(), [], TODAY)).toBeNull()
    expect(milestoneOffer(path(), [stage(1, 5.4)], TODAY)).toBeNull()
    expect(milestoneOffer(path(), [stage(1, 5.5)], TODAY)).toEqual(FREE)
    expect(milestoneOffer(path(), [stage(1, null)], TODAY)).toBeNull()
  })

  it('[AC27] opens normally in the final planned week with at least half the planned minutes', () => {
    // 10 weeks from 2026-12-21: week 10 begins 2027-02-22; half of 30 sessions x 30m = 450m
    const almost = path({}, { minutesDone: 420 })
    const ready = path({}, { minutesDone: 450 })
    expect(milestoneOffer(ready, [stage(1, 5.2)], '2027-02-21')).toBeNull()
    expect(milestoneOffer(almost, [stage(1, 5.2)], '2027-02-22')).toBeNull()
    expect(milestoneOffer(ready, [stage(1, 5.2)], '2027-02-22')).toEqual(FREE)
  })

  it('[AC27] stays open after a weaker stage', () => {
    expect(milestoneOffer(path(), [stage(2, 5.2), stage(1, 5.5)], TODAY)).toEqual(FREE)
  })

  it('[AC27] counts only the stages that ended after the last test, also the one it was taken in', () => {
    const tested = path({ lastTestStep: 2 })
    expect(milestoneOffer(tested, [stage(1, 6)], TODAY)).toBeNull()
    expect(milestoneOffer(tested, [stage(2, 5.5), stage(1, 6)], TODAY)).toEqual(FREE)
  })

  it('[AC28] costs credits in the same stage after a try, and is free again after one more stage finishes', () => {
    const sameStage = path({ lastTestStep: 3 }, { triedInStep: 3 })
    const nextStage = path({ lastTestStep: 2 }, { triedInStep: 2 })
    expect(milestoneOffer(sameStage, [stage(1, 6)], '2027-06-01')).toEqual(PAID)
    expect(milestoneOffer(nextStage, [stage(2, 5.2), stage(1, 6)], TODAY)).toEqual(FREE)
  })

  it('[AC13] has no test for a maintenance milestone or without a level', () => {
    expect(milestoneOffer(path({}, { isMaintenance: true }), [stage(1, 8)], TODAY)).toBeNull()
    expect(milestoneOffer(pathOf(), [stage(1, 8)], TODAY)).toBeNull()
  })
})
