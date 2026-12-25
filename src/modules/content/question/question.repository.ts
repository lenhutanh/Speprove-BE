import { Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { CreateInput, Entity, toEntity } from '~/core/persistence/entity.util'
import { Part2QuestionType, Part3QuestionType, Question, QuestionType } from './question.model'
import { IQuestionRepository } from './question.repository.interface'
import { difficultyFilter } from '../content-difficulty.util'
import { themeFilter } from '../theme/theme.util'
import { PART_KIND } from './question.constants'
import type { QuestionContentScope, QuestionsQueryType } from './question.type'
import { QUESTION_LIST } from './question.validation'
import { Page } from '~/core/persistence/list'

export class QuestionRepository extends BaseRepository<QuestionType> implements IQuestionRepository {
  constructor() {
    super(Question)
  }

  public async listByQuery(
    { parentId, difficulty, themeId, ...query }: QuestionsQueryType,
    ids?: string[]
  ): Promise<Page<Entity<QuestionType>>> {
    // Cast here: the base model has no path for parentId and themeId, so Mongoose would compare them as strings
    const theme = themeId && themeFilter(themeId)
    const where = {
      ...(parentId && { parentId: new Types.ObjectId(parentId) }),
      ...((difficulty || themeId) && {
        $and: [
          { part: PART_KIND.TWO },
          ...(difficulty ? [{ difficulty: difficultyFilter(difficulty) }] : []),
          ...(themeId ? [{ themeId: theme ? new Types.ObjectId(theme) : null }] : [])
        ]
      }),
      ...(ids && { _id: { $in: ids.map((id) => new Types.ObjectId(id)) } })
    }
    return await this.list(QUESTION_LIST, query, where)
  }

  public async findInScopes(scopes: QuestionContentScope[]): Promise<Entity<QuestionType>[]> {
    const branches = scopes.map(({ part, topicId, parentId, normalizedContents }) => ({
      part,
      topicId: topicId ? new Types.ObjectId(topicId) : null,
      parentId: parentId ? new Types.ObjectId(parentId) : null,
      normalizedContent: { $in: normalizedContents }
    }))
    const questions = await this.model.find({ $or: branches }).lean<QuestionType[]>()
    return questions.map((question) => toEntity(question))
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
