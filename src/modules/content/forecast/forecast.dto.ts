import type { ForecastPeriodStatus } from './forecast.constants'

export type ForecastResponseDto = {
  id: string
  name: string
  slug: string
  quarter: number
  year: number
  status: string
  thumbnail: string | null
  description: string | null
  validFrom: string
  validTo: string
  createdAt: string
}

export type ForecastSummaryDto = {
  id: string
  name: string
  slug: string
}

export type ForecastPeriodDto = { quarter: number; year: number }

export type ForecastPeriodStatusDto = {
  status: ForecastPeriodStatus
  current: ForecastPeriodDto
  published: ForecastPeriodDto | null
}
