import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { CreateInput, Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import type { Part2QuestionType, Part3QuestionType, QuestionType } from './question.model'
import type { QuestionContentScope, QuestionsQueryType } from './question.type'

export interface IQuestionRepository extends IBaseRepository<QuestionType> {
  listByQuery(query: QuestionsQueryType, ids?: string[]): Promise<Page<Entity<QuestionType>>>
  findInScopes(scopes: QuestionContentScope[]): Promise<Entity<QuestionType>[]>
  createPart1Question(data: CreateInput<QuestionType>): Promise<Entity<QuestionType>>
  createPart2Question(data: CreateInput<Part2QuestionType>): Promise<Entity<Part2QuestionType>>
  createPart3Question(data: CreateInput<Part3QuestionType>): Promise<Entity<Part3QuestionType>>
}
