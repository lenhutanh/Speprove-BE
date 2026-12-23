import { Compared } from '~/core/utils/period.util'
import type { AssessmentResultDto } from '../../assessment/public'
import type { AttemptStatus } from './attempt.constants'
import type { DayAnswers } from './attempt.type'

export type QuestionSnapshotDto = {
  content: string
  part: number
  topicId?: string
  topicName?: string
  category?: string
  bulletPoints: string[]
  parentId?: string
  parentContent?: string
}

export type AttemptSummaryDto = {
  overall: number | null
  fluency: number | null
  pronunciation: number | null
  lexical: number | null
  grammar: number | null
  confidence: number | null
  estimated: boolean
  scoringVersion?: string
  transcriptPreview?: string
}

export type AttemptFailureDto = { stage: string; code: string; message?: string; at: Date }

export type AttemptResponseDto = {
  id: string
  mockTestId?: string
  questionId: string
  audioFileId: string
  audioUrl?: string
  duration?: number
  part: number
  order: number
  status: AttemptStatus
  isPublic: boolean
  refundedAt?: Date
  question: QuestionSnapshotDto
  summary?: AttemptSummaryDto
  failure?: AttemptFailureDto
  createdAt: Date
  updatedAt: Date
}

export type AttemptDetailResponseDto = AttemptResponseDto &
  Omit<AssessmentResultDto, 'stages'> & {
    stages?: AssessmentResultDto['stages']
  }

export type AttemptLeaderboardDto = {
  id: string
  audioUrl?: string
  duration?: number
  transcript?: string
  scores: {
    overall: number | null
    fluency: number | null
    pronunciation: number | null
    lexical: number | null
    grammar: number | null
  }
  user: {
    id: string
    fullName: string
    avatar?: string
  } | null
  createdAt: Date
}

export type AttemptStatsDto = {
  learners: Compared
  returnRate: { current: number | null; previous: number | null }
  days: DayAnswers[]
  failed: number
}
