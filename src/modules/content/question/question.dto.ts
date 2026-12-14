import type { QuestionStatus } from './question.constants'

export type QuestionSummaryDto = {
  id: string
  content: string
  part: number
  category: string | null
  bulletPoints: string[]
  topicName: string | null
  parentContent: string | null
}

export type QuestionResponseDto = {
  id: string
  content: string
  part: number
  status: QuestionStatus
  topicId?: string
  category?: string
  bulletPoints?: string[]
  parentId?: string
  createdAt?: Date
  updatedAt?: Date
}
