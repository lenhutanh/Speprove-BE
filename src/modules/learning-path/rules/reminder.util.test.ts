import { describe, expect, it } from 'vitest'
import { NOW, pathOf, session, task, TODAY, week } from '../../../../tests/support/learning-path'
import type { PathState } from '../learning-path.type'
import { addDays } from './day.util'
import { pickReminder, refreshReminder } from './reminder.util'

const YESTERDAY = addDays(TODAY, -1)
const START = addDays(TODAY, -60)
const planned = week([session(TODAY, [task()], { kind: 'PART_2' })])

const remind = (path: Partial<PathState>, input: Partial<Parameters<typeof pickReminder>[0]> = {}) =>
  pickReminder({
    path: pathOf({ startDate: START, ...path }),
    week: planned,
    stageScores: [{ number: 1, score: 5.5, testId: null }],
    lastAnswerOn: YESTERDAY,
    today: TODAY,
    ...input
  })
const { reminder } = pathOf()
const examIn = (days: number) => ({ builtFor: { targetBand: 6.5, examDate: addDays(TODAY, days) } })

/** The stage before reached the milestone. */
const testIsOpen: Partial<PathState> = {
  milestones: [{ band: 5.5, weeks: 6, passedAt: null }],
  current: { band: 5.5, isMaintenance: false, startedAt: START, triedInStep: null, minutesDone: 0, sessionsDone: 0 },
  step: { number: 2 } as PathState['step']
}

describe('pickReminder', () => {
  it('[AC56] names the session of today, with its minutes', () => {
    expect(remind({})).toEqual({ kind: 'SESSION', session: 'PART_2', minutes: 30 })
  })

  it('[AC56] stays quiet after an answer of today, even before an exam', () => {
    expect(remind({}, { lastAnswerOn: TODAY })).toBeNull()
    expect(remind(examIn(30), { lastAnswerOn: TODAY })).toBeNull()
  })

  it('[AC56] stays quiet on a day without a session', () => {
    expect(remind({ studyDays: [2, 4, 6] })).toBeNull()
    expect(remind({}, { week: null })).toBeNull()
    expect(remind({}, { week: week([session(addDays(TODAY, 2), [task()])]) })).toBeNull()
    expect(remind({}, { week: week([session(TODAY, [], { builtAt: null })]) })).toBeNull()
    expect(remind({}, { week: week([session(TODAY, [task()], { doneAt: NOW })]) })).toBeNull()
  })

  it('[AC56] takes the exam first, then the open test, then the break', () => {
    const away = { lastAnswerOn: addDays(TODAY, -4) }
    expect(remind({ ...testIsOpen, ...examIn(30) }, away)).toEqual({ kind: 'EXAM', days: 30 })
    expect(remind({ ...testIsOpen, ...examIn(7) }, away)).toEqual({ kind: 'EXAM', days: 7 })
    expect(remind({ ...testIsOpen, ...examIn(29) }, away)).toMatchObject({ kind: 'MILESTONE_TEST', band: 5.5 })
    expect(remind({}, away)).toMatchObject({ kind: 'BREAK', isLast: false })
  })

  it('tells about an open milestone test once in a stage, never about a paid or a started one', () => {
    expect(remind(testIsOpen)).toMatchObject({ kind: 'MILESTONE_TEST', state: { testToldInStep: 2 } })
    expect(remind({ ...testIsOpen, reminder: { ...reminder, testToldInStep: 2 } })).toMatchObject({ kind: 'SESSION' })
    expect(remind({ ...testIsOpen, reminder: { ...reminder, testToldInStep: 1 } })).toMatchObject({
      kind: 'MILESTONE_TEST'
    })
    expect(remind({ ...testIsOpen, activeTestId: 'test' })).toMatchObject({ kind: 'SESSION' })
    const paid = { ...testIsOpen, lastTestStep: 2, current: { ...testIsOpen.current!, triedInStep: 2 } }
    expect(remind(paid)).toMatchObject({ kind: 'SESSION' })
  })

  it('[AC57] reminds after 3 days and after 7 days, then nothing more', () => {
    const after = (days: number, breakReminders: number) =>
      remind(
        { studyDays: [1, 3, 5, 6], reminder: { ...reminder, breakReminders } },
        { lastAnswerOn: addDays(TODAY, -days) }
      )

    expect(after(2, 0)).toMatchObject({ kind: 'SESSION' })
    expect(after(3, 0)).toEqual({ kind: 'BREAK', isLast: false, state: { breakReminders: 1 } })
    for (const days of [4, 5, 6]) expect(after(days, 1)).toBeNull()
    expect(after(7, 1)).toEqual({ kind: 'BREAK', isLast: true, state: { breakReminders: 2 } })
    expect(after(8, 2)).toBeNull()
  })

  it('[AC57] sends only the last one to a learner who is found after a week', () => {
    expect(remind({}, { lastAnswerOn: addDays(TODAY, -40) })).toMatchObject({ kind: 'BREAK', isLast: true })
  })

  it('[AC57] does not call it a break when no study day was missed', () => {
    // Monday: the 3 days before are Friday, Saturday and Sunday
    expect(remind({ studyDays: [1, 2, 3] }, { lastAnswerOn: addDays(TODAY, -3) })).toMatchObject({ kind: 'SESSION' })
  })

  it('counts from the start of the path for someone without an answer, or with only older ones', () => {
    expect(remind({ startDate: YESTERDAY }, { lastAnswerOn: null })).toMatchObject({ kind: 'SESSION' })
    expect(remind({ startDate: YESTERDAY }, { lastAnswerOn: START })).toMatchObject({ kind: 'SESSION' })
    expect(remind({ startDate: addDays(TODAY, -4) }, { lastAnswerOn: null })).toMatchObject({ kind: 'BREAK' })
  })

  it('stays quiet once the exam is over', () => {
    expect(remind(examIn(-1))).toBeNull()
  })
})

describe('[AC57] refreshReminder', () => {
  it('starts again when the learner practices, and keeps what was sent during the break', () => {
    const path = pathOf({ startDate: START, reminder: { ...reminder, hour: 8, breakReminders: 2 } })

    expect(refreshReminder(path, TODAY, TODAY)).toEqual({ ...reminder, hour: 8, breakReminders: 0 })
    expect(refreshReminder(path, addDays(TODAY, -3), TODAY)).toBe(path.reminder)
  })
})
