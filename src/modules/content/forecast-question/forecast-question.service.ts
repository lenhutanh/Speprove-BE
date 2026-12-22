import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { IForecastQuestionRepository } from './forecast-question.repository.interface'
import { isEntity } from '~/core/persistence/entity.util'
import { ForecastQuestionMapper } from './forecast-question.mapper'
import { AppError } from '~/core/errors/app.error'
import { ForecastQuestionQueryType, ImportQuestionType } from './forecast-question.type'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { PART_KIND, QUESTION_MESSAGES, QUESTION_STATUS, QUESTION_TOKENS } from '../question/question.constants'
import { IQuestionRepository } from '../question/question.repository.interface'
import { ForecastService } from '../forecast/forecast.service'
import { ForecastTopicService } from '../forecast-topic/forecast-topic.service'
import { FORECAST_MESSAGES, FORECAST_QUESTIONS_PER_SCOPE_MAX } from '../forecast/forecast.constants'
import { TOPIC_STATUS } from '../topic/topic.constants'
import { FORECAST_QUESTION_TOKENS } from '~/modules/content/forecast-question/forecast-question.constants'

@singleton()
export class ForecastQuestionService {
  constructor(
    @inject(FORECAST_QUESTION_TOKENS.IForecastQuestionRepository)
    private readonly forecastQuestionRepository: IForecastQuestionRepository,
    private readonly forecastQuestionMapper: ForecastQuestionMapper,
    @inject(QUESTION_TOKENS.IQuestionRepository)
    private readonly questionRepository: IQuestionRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly forecastService: ForecastService,
    private readonly forecastTopicService: ForecastTopicService
  ) {}

  public async importQuestions({ forecastId, part, questionIds, forecastTopicId }: ImportQuestionType) {
    const topicLinkId = part === PART_KIND.ONE ? forecastTopicId : undefined
    await this.forecastService.assertExists(forecastId)
    const topicId = topicLinkId ? await this.forecastTopicService.findLinkedTopicId(forecastId, topicLinkId) : undefined

    const questions = await this.questionRepository.findMany(
      { _id: { $in: questionIds }, part, ...(topicId ? { topicId } : {}) },
      { limit: questionIds.length }
    )
    if (questions.length !== questionIds.length) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.QUESTIONS_NOT_IN_BANK)
    }
    if (questions.some((question) => question.status === QUESTION_STATUS.DRAFT)) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.IS_DRAFT)
    }
    const parentOf = new Map(
      questions.map((question) => [question.id, String((question as { parentId?: unknown }).parentId ?? '')])
    )
    const parentIds = part === PART_KIND.THREE ? [...new Set(parentOf.values())] : undefined

    if ((await this.forecastQuestionRepository.count({ forecastId, questionId: { $in: questionIds } })) > 0) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, FORECAST_MESSAGES.QUESTION_LINKED)
    }
    if (parentIds) {
      const linkedCards = await this.forecastQuestionRepository.count({
        forecastId,
        part: PART_KIND.TWO,
        questionId: { $in: parentIds }
      })
      if (linkedCards !== parentIds.length) {
        throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.CUE_CARD_NOT_LINKED)
      }
    }

    const scopes = await this.forecastQuestionRepository.orderStats(forecastId, part, {
      forecastTopicId: topicLinkId,
      parentIds
    })
    const documents = questionIds.map((questionId) => {
      const parentId = parentIds ? parentOf.get(questionId) : undefined
      const scope = scopes.get(parentId ?? '') ?? { count: 0, lastOrder: 0 }
      scopes.set(parentId ?? '', { count: scope.count + 1, lastOrder: scope.lastOrder + 1 })
      return { forecastId, questionId, part, order: scope.lastOrder + 1, forecastTopicId: topicLinkId, parentId }
    })
    if ([...scopes.values()].some((scope) => scope.count > FORECAST_QUESTIONS_PER_SCOPE_MAX[part])) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.TOO_MANY_QUESTIONS)
    }

    await this.transactionRunner.run(async () => {
      await this.forecastQuestionRepository.bulkWrite(documents.map((document) => ({ insertOne: { document } })))
    })
  }

  public async getList(query: ForecastQuestionQueryType, asAdmin: boolean) {
    await this.forecastService.assertReadable(query.forecastId, asAdmin)
    const hiddenTopicLinkIds = asAdmin ? [] : await this.forecastTopicService.findInactiveLinkIds(query.forecastId)
    if (query.forecastTopicId && hiddenTopicLinkIds.includes(query.forecastTopicId)) {
      throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.TOPIC_LINK_NOT_FOUND)
    }
    const { data, meta } = await this.forecastQuestionRepository.getList(query, !asAdmin, hiddenTopicLinkIds)
    return { data: this.forecastQuestionMapper.toResponseList(data), meta }
  }

  public async getReadableDetails(id: string, asAdmin: boolean) {
    const current = await this.findDetails(id)
    await this.forecastService.assertReadable(this.relationId(current.forecastId) as string, asAdmin)
    const hidden =
      current.questionId?.status === QUESTION_STATUS.INACTIVE ||
      current.questionId?.parentId?.status === QUESTION_STATUS.INACTIVE ||
      current.forecastTopicId?.topicId?.status === TOPIC_STATUS.INACTIVE
    if (!asAdmin && hidden) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.QUESTION_NOT_FOUND)
    return await this.toDetails(current, !asAdmin)
  }

  public async getDetails(id: string) {
    return await this.toDetails(await this.findDetails(id), false)
  }

  private async findDetails(id: string): Promise<any> {
    const current = await this.forecastQuestionRepository.findById(id, {
      populate: [
        { path: 'questionId', populate: { path: 'parentId' } },
        { path: 'forecastId', select: 'name slug' },
        { path: 'forecastTopicId', select: 'topicId', populate: { path: 'topicId', select: 'name slug status' } }
      ]
    })
    if (!current) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.QUESTION_NOT_FOUND)
    return current
  }

  private async toDetails(current: any, onlyActive: boolean) {
    const forecastId = this.relationId(current.forecastId) as string
    const cueCardLink =
      current.part === PART_KIND.THREE && current.parentId
        ? await this.forecastQuestionRepository.findOne({
            forecastId,
            part: PART_KIND.TWO,
            questionId: this.relationId(current.parentId)
          })
        : null
    const navigation = await this.forecastQuestionRepository.findNeighbours(
      {
        forecastId,
        part: current.part,
        order: current.order,
        forecastTopicId: this.relationId(current.forecastTopicId),
        parentId: this.relationId(current.parentId),
        category: current.part === PART_KIND.TWO ? current.questionId?.category : undefined
      },
      onlyActive
    )
    return this.forecastQuestionMapper.toResponse({
      ...current,
      cueCardLinkId: cueCardLink?.id ?? null,
      prev: navigation.prev,
      next: navigation.next
    })
  }

  private relationId(value: any): string | undefined {
    if (!value) return undefined
    return String(isEntity(value) ? value.id : value)
  }

  public async getRandomPart1Questions(forecastTopicId: string, limit: number) {
    const links = await this.forecastQuestionRepository.getRandomPart1Questions(forecastTopicId, limit)
    return this.requireEnough(links, limit)
  }

  public async getRandomPart2Question(forecastId: string, excludeQuestionIds: string[], minPart3Questions: number) {
    const link = await this.forecastQuestionRepository.getRandomPart2Question(
      forecastId,
      excludeQuestionIds,
      minPart3Questions
    )
    if (!link) throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.NOT_ENOUGH_CONTENT)
    return link
  }

  public async getRandomPart3Questions(forecastId: string, parentId: string, limit: number) {
    const links = await this.forecastQuestionRepository.getRandomPart3Questions(forecastId, parentId, limit)
    return this.requireEnough(links, limit)
  }

  private requireEnough<T>(links: T[], limit: number): T[] {
    if (links.length < limit)
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.NOT_ENOUGH_CONTENT)
    return links
  }
}
