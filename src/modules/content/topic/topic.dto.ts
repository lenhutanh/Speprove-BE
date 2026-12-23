import type { ContentDifficulty } from '../content-difficulty.constants'
import type { TopicStatus } from './topic.constants'

export type TopicResponseDto = {
  id: string
  name: string
  slug: string
  difficulty: ContentDifficulty
  status: TopicStatus
}

export type TopicSummaryDto = {
  id: string
  name: string
  slug: string
}

export type ImportTopicsReportDto = {
  created: number
  reused: number
}

export type TopicDifficultyDto = {
  id: string
  name: string
  difficulty: ContentDifficulty
}
