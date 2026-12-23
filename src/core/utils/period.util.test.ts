import { describe, expect, it } from 'vitest'
import { fillDays, Period, periodOf, vietnamDate } from '~/core/utils/period.util'

describe('period', () => {
  it('starts each period at midnight in Vietnam, with today as the last day', () => {
    const period = periodOf(7, Date.parse('2026-12-23T12:00:00+07:00'))

    expect(period.from).toEqual(new Date('2026-12-17T00:00:00+07:00'))
    expect(period.previousFrom).toEqual(new Date('2026-12-10T00:00:00+07:00'))
    expect(period.beforePreviousFrom).toEqual(new Date('2026-12-03T00:00:00+07:00'))
  })

  it('changes the day at midnight in Vietnam, not at midnight in UTC', () => {
    expect(periodOf(7, Date.parse('2026-12-22T23:59:59+07:00')).from).toEqual(new Date('2026-12-16T00:00:00+07:00'))
    expect(periodOf(7, Date.parse('2026-12-23T00:00:00+07:00')).from).toEqual(new Date('2026-12-17T00:00:00+07:00'))
    expect(vietnamDate(new Date('2026-12-22T17:00:00Z'))).toBe('2026-12-23')
    expect(vietnamDate(new Date('2026-12-22T16:59:59Z'))).toBe('2026-12-22')
  })

  it('lists every day once, across the end of a year', () => {
    const datesOf = (period: Period) => fillDays(period, [], (date) => ({ date })).map((day) => day.date)

    expect(datesOf(periodOf(7, Date.parse('2027-01-03T08:00:00+07:00')))).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03'
    ])
    expect(datesOf(periodOf(90))).toHaveLength(90)
  })

  it('fills the days without a row and leaves out the days before the period', () => {
    const period = periodOf(7, Date.parse('2026-12-23T12:00:00+07:00'))
    const rows = [
      { date: '2026-12-16', amount: 9 },
      { date: '2026-12-18', amount: 5 }
    ]
    const days = fillDays(period, rows, (date) => ({ date, amount: 0 }))
    expect(days.map((day) => day.amount)).toEqual([0, 5, 0, 0, 0, 0, 0])
    expect(days[0].date).toBe('2026-12-17')
  })
})
