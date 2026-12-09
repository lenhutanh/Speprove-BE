import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { QUESTION_LIST, questionBodySchema, updateQuestionSchema } from '~/modules/content/question/question.validation'

export type CreateQuestionBodyType = z.infer<typeof questionBodySchema>
export type UpdateQuestionBodyType = z.infer<typeof updateQuestionSchema>['body']
export type QuestionsQueryType = ListQuery<typeof QUESTION_LIST>
