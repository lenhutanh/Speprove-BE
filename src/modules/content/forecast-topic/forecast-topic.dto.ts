import type { ContentDifficulty } from '../content-difficulty.constants'
import { ForecastSummaryDto } from '../forecast/forecast.dto'
import { TopicSummaryDto } from '../topic/topic.dto'

export type ForecastTopicResponseDto = {
  id: string
  forecast?: ForecastSummaryDto
  order: number
  topic: TopicSummaryDto
  name: string
  slug: string
}

/** Not for a learner: the difficulty is a tool of the learning path */
export type AdminForecastTopicDto = ForecastTopicResponseDto & { difficulty: ContentDifficulty; questionCount: number }
