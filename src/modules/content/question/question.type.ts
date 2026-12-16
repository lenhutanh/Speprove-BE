import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import type { PartKind } from './question.constants'
import { QUESTION_LIST, questionBodySchema, updateQuestionSchema } from './question.validation'

export type CreateQuestionBodyType = z.infer<typeof questionBodySchema>
export type UpdateQuestionBodyType = z.infer<typeof updateQuestionSchema>['body']
export type QuestionsQueryType = ListQuery<typeof QUESTION_LIST>

export interface QuestionContentScope {
  part: PartKind
  topicId?: string
  parentId?: string
  normalizedContents: string[]
}
