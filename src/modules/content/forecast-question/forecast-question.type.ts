import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { FORECAST_QUESTION_LIST, importQuestionsSchema } from './forecast-question.validation'

export type ForecastQuestionQueryType = ListQuery<typeof FORECAST_QUESTION_LIST>

export type ImportQuestionType = z.infer<typeof importQuestionsSchema>['body']
