import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { ATTEMPT_LIST, createAttemptSchema, getLeaderboardSchema, getWordAudioSchema } from './attempt.validation'

export type CreateAttemptBodyType = z.infer<typeof createAttemptSchema>['body']

export type AttemptQueryType = ListQuery<typeof ATTEMPT_LIST>

export type GetTopAttemptQueryType = z.infer<typeof getLeaderboardSchema>['query']

export type GetWordAudioQueryType = z.infer<typeof getWordAudioSchema>['query']

export type LearnerCounts = {
  current: number
  previous: number
  beforePrevious: number
  returned: number
  previousReturned: number
}

export type DayAnswers = { date: string; practice: number; mock: number }
