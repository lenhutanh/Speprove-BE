import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import type { ContentDifficulty } from '../content-difficulty.constants'
import type { PartKind } from '../question/question.constants'
import { FORECAST_QUESTION_LIST, importQuestionsSchema } from './forecast-question.validation'

export type OfferedLinkRow = { linkId: string; forecastId: string; questionId: string }

export type OfferedQuestionRow = {
  linkId: string
  questionId: string
  part: PartKind
  content: string
  topicId?: string
  parentId?: string
  difficulty?: ContentDifficulty
  themeId?: string | null
}

export type NewForecastQuestion = {
  forecastId: string
  questionId: string
  part: PartKind
  forecastTopicId?: string
  parentId?: string
}

/** By topic link for Part 1, by cue card for Part 3, one entry with an empty key for Part 2 */
export type OrderScopes = Map<string, { count: number; lastOrder: number }>

export type ForecastContentRow = { cueCards: number; filledTopics: number; filledCueCards: number }

export type ForecastQuestionQueryType = ListQuery<typeof FORECAST_QUESTION_LIST>

export type ImportQuestionType = z.infer<typeof importQuestionsSchema>['body']
