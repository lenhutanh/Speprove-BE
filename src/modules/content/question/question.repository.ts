import { Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { CreateInput, Entity } from '~/core/persistence/entity.util'
import { Part2QuestionType, Part3QuestionType, Question, QuestionType } from './question.model'
import { IQuestionRepository } from './question.repository.interface'
import { PART_KIND } from './question.constants'
import type { QuestionsQueryType } from './question.type'
import { QUESTION_LIST } from './question.validation'
import { Page } from '~/core/persistence/list'

export class QuestionRepository extends BaseRepository<QuestionType> implements IQuestionRepository {
  constructor() {
    super(Question)
  }

  public async listByQuery({ parentId, ...query }: QuestionsQueryType): Promise<Page<Entity<QuestionType>>> {
    // Cast here: the base model has no parentId path, so Mongoose would compare it as a string
    const where = parentId ? { parentId: new Types.ObjectId(parentId) } : {}
    return await this.list(QUESTION_LIST, query, where)
  }

  public async createPart1Question(data: CreateInput<QuestionType>): Promise<Entity<QuestionType>> {
    const question = await this.create({
      ...data,
      part: PART_KIND.ONE
    })
    return question as Entity<QuestionType>
  }

  public async createPart2Question(data: CreateInput<Part2QuestionType>): Promise<Entity<Part2QuestionType>> {
    const question = await this.create({
      ...data,
      part: PART_KIND.TWO
    })
    return question as Entity<Part2QuestionType>
  }

  public async createPart3Question(data: CreateInput<Part3QuestionType>): Promise<Entity<Part3QuestionType>> {
    const question = await this.create({
      ...data,
      part: PART_KIND.THREE
    })
    return question as Entity<Part3QuestionType>
  }
}
