import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import type { ContentDifficulty } from '../content-difficulty.constants'
import type { PartKind } from '../question/question.constants'
import { FORECAST_QUESTION_LIST, importQuestionsSchema } from './forecast-question.validation'

export type OfferedQuestionRow = {
  linkId: string
  questionId: string
  part: PartKind
  content: string
  topicId?: string
  parentId?: string
  difficulty?: ContentDifficulty
}

export type ForecastQuestionQueryType = ListQuery<typeof FORECAST_QUESTION_LIST>

export type ImportQuestionType = z.infer<typeof importQuestionsSchema>['body']
