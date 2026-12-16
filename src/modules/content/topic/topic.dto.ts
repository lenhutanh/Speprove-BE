import type { TopicStatus } from './topic.constants'

export type TopicResponseDto = {
  id: string
  name: string
  slug: string
  status: TopicStatus
}

export type TopicSummaryDto = {
  id: string
  name: string
  slug: string
}
