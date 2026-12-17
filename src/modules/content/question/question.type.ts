import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import type { PART_KIND, PartKind } from './question.constants'
import {
  activateDraftsSchema,
  importQuestionsSchema,
  QUESTION_LIST,
  questionBodySchema,
  updateQuestionSchema
} from './question.validation'

export type CreateQuestionBodyType = z.infer<typeof questionBodySchema>
export type UpdateQuestionBodyType = z.infer<typeof updateQuestionSchema>['body']
export type ActivateDraftsBodyType = z.infer<typeof activateDraftsSchema>['body']
export type ImportQuestionsBodyType = z.infer<typeof importQuestionsSchema>['body']
export type ImportTargetBodyType = Exclude<ImportQuestionsBodyType, { part: typeof PART_KIND.TWO }>
export type QuestionsQueryType = ListQuery<typeof QUESTION_LIST>

export interface QuestionContentScope {
  part: PartKind
  topicId?: string
  parentId?: string
  normalizedContents: string[]
}
