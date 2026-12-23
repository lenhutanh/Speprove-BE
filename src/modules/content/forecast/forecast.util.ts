import { generateSlug } from '~/modules/content/slugify.util'
import type { TokenPayload } from '~/core/security/token-payload.type'
import { vietnamDate } from '~/core/utils/period.util'
import { FORECAST_PERIOD_STATUS, ForecastPeriodStatus, MONTHS_PER_QUARTER } from './forecast.constants'
import type { ForecastPeriodDto } from './forecast.dto'

export const forecastPeriodName = (quarter: number, year: number): string =>
  `IELTS Speaking Forecast Q${quarter} ${year}`

export const forecastPeriodSlug = (quarter: number, year: number): string =>
  generateSlug(forecastPeriodName(quarter, year))

export const isForecastAdmin = (user?: TokenPayload): boolean =>
  !!user && (user.isSuperAdmin || user.permissions.includes('FORECAST:LIST'))

export const forecastPeriodAt = (now: Date): ForecastPeriodDto => {
  const [year, month] = vietnamDate(now).split('-').map(Number)
  return { quarter: Math.ceil(month / MONTHS_PER_QUARTER), year }
}

export const forecastPeriodStatus = (
  published: ForecastPeriodDto | null,
  current: ForecastPeriodDto
): ForecastPeriodStatus => {
  if (!published) return FORECAST_PERIOD_STATUS.MISSING
  const isOlder =
    published.year < current.year || (published.year === current.year && published.quarter < current.quarter)
  return isOlder ? FORECAST_PERIOD_STATUS.OUTDATED : FORECAST_PERIOD_STATUS.CURRENT
}
