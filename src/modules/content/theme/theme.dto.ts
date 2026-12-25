import type { ContentDifficulty } from '../content-difficulty.constants'
import type { ThemeStatus } from './theme.constants'

export type ThemeRefDto = { id: string; name: string }

export type ThemeResponseDto = {
  id: string
  name: string
  slug: string
  order: number
  status: ThemeStatus
}

export type DifficultyCountsDto = Record<ContentDifficulty, number>

/** Questions of the active forecast. A Part 3 question has the difficulty of its cue card */
export type ThemeCountsDto = {
  part1: DifficultyCountsDto
  cueCards: DifficultyCountsDto
  part3: DifficultyCountsDto
}

export type ThemeOverviewItemDto = ThemeResponseDto & { counts: ThemeCountsDto; isEnough: boolean }

export type ThemeOverviewDto = {
  forecastId: string | null
  themes: ThemeOverviewItemDto[]
  withoutTheme: { topics: number; cueCards: number }
}
