import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { IForecastQuestionRepository } from './forecast-question.repository.interface'
import { isEntity } from '~/core/persistence/entity.util'
import { ForecastQuestionMapper } from './forecast-question.mapper'
import { AppError } from '~/core/errors/app.error'
import { StatusCodes } from 'http-status-codes'
import { ForecastQuestionQueryType, ImportQuestionType } from './forecast-question.type'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IQuestionRepository } from '../question/question.repository.interface'
import { PART_KIND } from '../question/question.constants'

@singleton()
export class ForecastQuestionService {
  constructor(
    @inject(TOKENS.IForecastQuestionRepository)
    private readonly forecastQuestionRepository: IForecastQuestionRepository,
    private readonly forecastQuestionMapper: ForecastQuestionMapper,
    @inject(TOKENS.IQuestionRepository)
    private readonly questionRepository: IQuestionRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async importQuestions(data: ImportQuestionType) {
    const { forecastId, part, questionIds, forecastTopicId } = data
    if (part === PART_KIND.ONE && !forecastTopicId) {
      throw new AppError('forecastTopicId is required for Part 1', StatusCodes.BAD_REQUEST)
    }

    const validQuestions = await this.questionRepository.findMany(
      { _id: { $in: questionIds }, part },
      { limit: questionIds.length }
    )

    if (validQuestions.length !== questionIds.length) {
      throw new AppError(`Dữ liệu câu hỏi Part ${part} không khớp hoặc không tồn tại`, StatusCodes.BAD_REQUEST)
    }

    const topicId = part === PART_KIND.ONE && forecastTopicId ? forecastTopicId : undefined

    await this.transactionRunner.run(async () => {
      const deleteFilter: any = { forecastId, part: part }
      if (part === PART_KIND.ONE && forecastTopicId) {
        deleteFilter.forecastTopicId = topicId
      }
      await this.forecastQuestionRepository.hardDeleteMany(deleteFilter)

      const ops = questionIds.map((id, index) => ({
        updateOne: {
          filter: { forecastId, questionId: id, part: part },
          update: {
            $set: {
              order: index,
              forecastTopicId: topicId
            }
          },
          upsert: true
        }
      }))

      await this.forecastQuestionRepository.bulkWrite(ops)
    })
  }

  public async getList(query: ForecastQuestionQueryType) {
    const { data, pagination } = await this.forecastQuestionRepository.getList(query)
    return {
      data: this.forecastQuestionMapper.toResponseList(data),
      pagination
    }
  }

  public async getDetails(id: string) {
    const current = await this.forecastQuestionRepository.findById(id, {
      populate: [
        {
          path: 'questionId',
          populate: { path: 'parentId' }
        },
        {
          path: 'forecastId',
          select: 'name slug'
        },
        {
          path: 'forecastTopicId',
          select: 'topicId',
          populate: { path: 'topicId', select: 'name slug' }
        }
      ]
    })

    if (!current) {
      throw new AppError('Question not found', StatusCodes.NOT_FOUND)
    }

    const navigation = await this.getPrevNext(current)

    return this.forecastQuestionMapper.toResponse({
      ...current,
      prev: navigation.prev,
      next: navigation.next
    })
  }

  private async getPrevNext(current: any) {
    const baseFilter = await this.buildNavigationFilter(current)

    const [prev, next] = await Promise.all([
      this.forecastQuestionRepository.findOne(
        {
          ...baseFilter,
          order: { $lt: current.order }
        },
        {
          sort: { order: -1 },
          populate: { path: 'questionId', select: 'content' }
        }
      ),

      this.forecastQuestionRepository.findOne(
        {
          ...baseFilter,
          order: { $gt: current.order }
        },
        {
          sort: { order: 1 },
          populate: { path: 'questionId', select: 'content' }
        }
      )
    ])

    return {
      prev: prev ? { id: prev.id, content: (prev.questionId as any).content } : null,
      next: next ? { id: next.id, content: (next.questionId as any).content } : null
    }
  }

  private async buildNavigationFilter(current: any) {
    const filter: any = {
      forecastId: this.getRelationId(current.forecastId),
      part: current.part
    }

    if (current.part === PART_KIND.ONE) {
      filter.forecastTopicId = this.getRelationId(current.forecastTopicId)
      return filter
    }

    if (current.part === PART_KIND.TWO) {
      const questionIds = await this.getPart2QuestionIdsByCategory(current.questionId.category)

      filter.questionId = { $in: questionIds }
      return filter
    }

    if (current.part === PART_KIND.THREE) {
      const questionIds = await this.getPart3QuestionIdsByParent(this.getRelationId(current.questionId.parentId))

      filter.questionId = { $in: questionIds }
      return filter
    }

    return filter
  }

  private getRelationId(value: any) {
    return isEntity(value) ? value.id : value
  }

  private async getPart2QuestionIdsByCategory(category: string) {
    const questions = await this.questionRepository.findMany(
      {
        part: PART_KIND.TWO,
        category
      },
      {
        select: '_id',
        limit: MAX_READ
      }
    )

    return questions.map((item) => item.id)
  }

  private async getPart3QuestionIdsByParent(parentId: string) {
    const questions = await this.questionRepository.findMany(
      {
        part: PART_KIND.THREE,
        parentId
      },
      {
        select: '_id',
        limit: MAX_READ
      }
    )

    return questions.map((item) => item.id)
  }

  public async getRandomPart1Questions(forecastTopicId: string, limit: number) {
    return await this.forecastQuestionRepository.getRandomPart1Questions(forecastTopicId, limit)
  }

  public async getRandomPart2Question(forecastId: string, excludeIds: string[]) {
    const result = await this.forecastQuestionRepository.getRandomPart2Question(forecastId, excludeIds)
    if (!result) throw new AppError('No part 2 question can be found', StatusCodes.NOT_FOUND, ERROR_CODES.NOT_FOUND)
    return result
  }

  public async getRandomPart3Questions(forecastId: string, parentId: string, limit: number) {
    return await this.forecastQuestionRepository.getRandomPart3Questions(forecastId, parentId, limit)
  }
}
