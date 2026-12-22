import { generateSlug } from '~/modules/content/slugify.util'
import type { TokenPayload } from '~/core/security/token-payload.type'
import { FORECAST_LIST_PERMISSION } from './forecast.constants'

export const forecastPeriodName = (quarter: number, year: number): string =>
  `IELTS Speaking Forecast Q${quarter} ${year}`

export const forecastPeriodSlug = (quarter: number, year: number): string =>
  generateSlug(forecastPeriodName(quarter, year))

export const isForecastAdmin = (user?: TokenPayload): boolean =>
  !!user && (user.isSuperAdmin || user.permissions.includes(FORECAST_LIST_PERMISSION))
