import type { ContentDifficulty } from '../content-difficulty.constants'
import type { ThemeRefDto } from '../theme/theme.dto'
import type { QuestionStatus } from './question.constants'

export type QuestionSummaryDto = {
  id: string
  content: string
  part: number
  category: string | null
  bulletPoints: string[]
  topicId: string | null
  topicName: string | null
  parentId: string | null
  parentContent: string | null
}

export type ImportQuestionsReportDto = {
  created: number
  reused: number
}

export type ActivateDraftsReportDto = {
  activated: number
}

export type QuestionResponseDto = {
  id: string
  content: string
  part: number
  status: QuestionStatus
  topicId?: string
  category?: string
  difficulty?: ContentDifficulty
  theme?: ThemeRefDto | null
  bulletPoints?: string[]
  parentId?: string
  topicName?: string
  parentContent?: string
  createdAt?: Date
  updatedAt?: Date
}
