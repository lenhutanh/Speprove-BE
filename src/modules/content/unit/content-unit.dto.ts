import type { ForecastStatusType } from '../forecast/forecast.constants'

export type ContentUnitNameDto = { id: string; name: string }

export type ForecastOptionDto = {
  id: string
  quarter: number
  year: number
  status: ForecastStatusType
}

export type ForecastScopeDto = {
  forecasts: ForecastOptionDto[]
  current: ForecastOptionDto | null
  previous: ForecastOptionDto | null
}
