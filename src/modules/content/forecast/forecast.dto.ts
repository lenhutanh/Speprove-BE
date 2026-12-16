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
