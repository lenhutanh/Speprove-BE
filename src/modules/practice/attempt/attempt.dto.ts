import { Compared } from '~/core/utils/period.util'
import type { AssessmentResultDto } from '../../assessment/public'
import type { ForecastOptionDto } from '../../content/public'
import type { Criterion } from '../practice.constants'
import type { AttemptStatus, LearnerLevel } from './attempt.constants'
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
  forecastId?: string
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

/** Failed scorings in a row; `startId` stays the same for as long as the row lasts */
export type FailureStreakDto = { startId: string; count: number }

export type AttemptStatsDto = {
  learners: Compared
  returnRate: { current: number | null; previous: number | null }
  days: DayAnswers[]
  failed: number
}

export type ForecastRefDto = {
  id: string
  quarter: number
  year: number
}

export type ComparedBandDto = {
  current: number | null
  previous: number | null
}

export type LearnerOverviewDto = {
  forecasts: ForecastOptionDto[]
  forecast: ForecastRefDto | null
  previous: ForecastRefDto | null
  levels: { level: LearnerLevel; learners: number }[]
  average: ComparedBandDto
  criteria: Record<Criterion, ComparedBandDto>
}

export type WeakestCriterionDto = {
  criterion: Criterion
  band: number
}

export type ContentUnitDto = {
  id: string
  name: string | null
  attempts: number
  scored: number
  band: number | null
  weakest: WeakestCriterionDto | null
}

export type PartCoverageDto = {
  total: number
  practiced: number
}

export type ContentStatsDto = {
  coverage: PartCoverageDto | null
  mostUsed: ContentUnitDto[]
  leastUsed: ContentUnitDto[]
  lowest: ContentUnitDto[]
  average: number | null
}

export type PracticeSummaryDto = {
  total: number
  practiced: number
  /** Every topic and cue card of the set; a cue card counts its Part 3 questions too */
  units: { unitId: string; total: number; practiced: number }[]
  /** Only the questions this learner practiced */
  questions: { questionId: string; attempts: number; best: number | null }[]
}
