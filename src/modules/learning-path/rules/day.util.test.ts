import { describe, expect, it } from 'vitest'
import { addDays, addWeeks, daysBetween, isStudyDay, studyDatesOfWeek, weekStartOn } from './day.util'

describe('days', () => {
  it('counts over the end of a month and a year', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addWeeks('2027-02-20', 2)).toBe('2027-03-06')
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3)
  })

  it('knows the study days, with Sunday as 7', () => {
    expect(isStudyDay('2026-12-20', [7])).toBe(true)
    expect(studyDatesOfWeek('2026-12-23', [1, 3, 5])).toEqual(['2026-12-23', '2026-12-25', '2026-12-28'])
  })

  it('[AC24] counts the weeks from the day the path starts, also after weeks away', () => {
    expect(weekStartOn('2026-12-23', '2026-12-23')).toBe('2026-12-23')
    expect(weekStartOn('2026-12-23', '2026-12-29')).toBe('2026-12-23')
    expect(weekStartOn('2026-12-23', '2027-01-20')).toBe('2027-01-20')
    expect(weekStartOn('2026-12-23', '2027-01-19')).toBe('2027-01-13')
  })
})
