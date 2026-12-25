import type { ContentDifficulty } from '../content-difficulty.constants'
import type { ForecastStatusType } from '../forecast/forecast.constants'
import type { PART_KIND, PartKind } from '../question/question.constants'
import type { ThemeRefDto } from '../theme/theme.dto'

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

export type CatalogQuestionDto = {
  questionId: string
  linkId: string
  part: PartKind
  content: string
  wordCount: number
}

export type CatalogUnitDto = {
  id: string
  part: typeof PART_KIND.ONE | typeof PART_KIND.TWO
  name: string
  difficulty: ContentDifficulty
  themeId: string | null
  questions: CatalogQuestionDto[]
}

/** Where a learner can practice a question they already know */
export type PracticeLinkDto = { forecastSlug: string; forecastQuestionId: string }

export type CatalogDto = {
  forecastId: string
  forecastSlug: string
  /** The active themes, in the order learners meet them */
  themes: ThemeRefDto[]
  units: CatalogUnitDto[]
}
