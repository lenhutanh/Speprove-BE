import { describe, expect, it } from 'vitest'
import { forecastPeriodAt, forecastPeriodStatus } from '~/modules/content/forecast/forecast.util'

describe('forecast period', () => {
  it.each([
    ['2026-01-01T00:00:00+07:00', 1, 2026],
    ['2026-04-30T23:59:59+07:00', 1, 2026],
    ['2026-05-01T00:00:00+07:00', 2, 2026],
    ['2026-08-31T23:59:59+07:00', 2, 2026],
    ['2026-09-01T00:00:00+07:00', 3, 2026],
    ['2026-12-31T23:59:59+07:00', 3, 2026],
    ['2027-01-01T00:00:00+07:00', 1, 2027]
  ])('%s is in quarter %i of %i in Vietnam', (at, quarter, year) => {
    expect(forecastPeriodAt(new Date(at))).toEqual({ quarter, year })
  })

  it('is outdated only when the published forecast is older than the current period', () => {
    const current = { quarter: 2, year: 2026 }

    expect(forecastPeriodStatus(null, current)).toBe('MISSING')
    expect(forecastPeriodStatus({ quarter: 1, year: 2026 }, current)).toBe('OUTDATED')
    expect(forecastPeriodStatus({ quarter: 3, year: 2025 }, current)).toBe('OUTDATED')
    expect(forecastPeriodStatus({ quarter: 2, year: 2026 }, current)).toBe('CURRENT')
    expect(forecastPeriodStatus({ quarter: 1, year: 2027 }, current)).toBe('CURRENT')
  })
})
