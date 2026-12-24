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

/** A topic without a question, or a cue card without a Part 3 question, is an empty place of the forecast */
export type ForecastContentDto = { topics: number; cueCards: number; emptyTopics: number; emptyCueCards: number }

export type AdminForecastDto = ForecastResponseDto & { content: ForecastContentDto }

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
