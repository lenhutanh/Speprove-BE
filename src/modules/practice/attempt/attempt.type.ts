import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import type { PartKind } from '../../content/public'
import type { AttemptSummary } from './attempt.model'
import { Criterion } from '../practice.constants'
import {
  ATTEMPT_LIST,
  contentStatsSchema,
  createAttemptSchema,
  getLeaderboardSchema,
  getWordAudioSchema,
  practiceSummarySchema
} from './attempt.validation'

export type CreateAttemptBodyType = z.infer<typeof createAttemptSchema>['body']

export type AttemptQueryType = ListQuery<typeof ATTEMPT_LIST>

export type GetTopAttemptQueryType = z.infer<typeof getLeaderboardSchema>['query']

export type GetWordAudioQueryType = z.infer<typeof getWordAudioSchema>['query']

export type PracticeSummaryQueryType = z.infer<typeof practiceSummarySchema>['query']

export type ContentStatsQueryType = z.infer<typeof contentStatsSchema>['query']

export type LearnerCounts = {
  current: number
  previous: number
  beforePrevious: number
  returned: number
  previousReturned: number
}

export type DayAnswers = { date: string; practice: number; mock: number }

export type ScoreField = 'overall' | Criterion

export type ScoreBucket = { sum: number; count: number }

export type BandCount = { band: number | null; learners: number }

export type ForecastScoreTotals = { forecastId: string } & Record<ScoreField, ScoreBucket>

export type ForecastSummary = {
  levels: BandCount[]
  scores: ForecastScoreTotals[]
}

export type PracticedQuestion = { questionId: string; attempts: number; best: number | null }

export type LatestAnswer = {
  id: string
  questionId: string
  part: PartKind
  unitId: string | null
  content: string
  mockTestId: string | null
  summary: AttemptSummary
  submittedAt: Date
}

export type PracticedUnit = { unitId: string; lastAt: Date }

export type UnitTotals = { unitId: string | null; attempts: number } & Record<ScoreField, ScoreBucket>
