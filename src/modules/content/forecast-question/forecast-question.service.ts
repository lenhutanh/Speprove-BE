import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { IForecastQuestionRepository } from './forecast-question.repository.interface'
import { isEntity } from '~/core/persistence/entity.util'
import { ForecastQuestionMapper } from './forecast-question.mapper'
import { AppError } from '~/core/errors/app.error'
import type { RemovedLinksDto } from './forecast-question.dto'
import { ForecastQuestionQueryType, ImportQuestionType } from './forecast-question.type'
import { appendInOrder } from './forecast-question.util'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { PART_KIND, QUESTION_MESSAGES, QUESTION_STATUS, QUESTION_TOKENS } from '../question/question.constants'
import { IQuestionRepository } from '../question/question.repository.interface'
import { ForecastService } from '../forecast/forecast.service'
import { ForecastTopicService } from '../forecast-topic/forecast-topic.service'
import { FORECAST_MESSAGES } from '../forecast/forecast.constants'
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

    const scopeIds = parentIds ?? (topicLinkId ? [topicLinkId] : undefined)
    const documents = appendInOrder(
      questionIds.map((questionId) => ({
        forecastId,
        questionId,
        part,
        forecastTopicId: topicLinkId,
        parentId: parentIds && parentOf.get(questionId)
      })),
      await this.forecastQuestionRepository.orderStats(forecastId, part, scopeIds)
    )

    await this.transactionRunner.run(async () => {
      await this.forecastQuestionRepository.bulkWrite(documents.map((document) => ({ insertOne: { document } })))
    })
  }

  /** The topic stays in the bank and in the other forecasts. Its questions leave this forecast with it. */
  public async removeTopic(forecastTopicId: string): Promise<RemovedLinksDto> {
    const forecastId = await this.forecastTopicService.findForecastId(forecastTopicId)
    return await this.transactionRunner.run(async () => {
      const removedQuestions = await this.forecastQuestionRepository.hardDeleteMany({ forecastTopicId })
      await this.forecastTopicService.remove(forecastTopicId)
      await this.forecastService.assertKeepsContent(forecastId)
      return { removedQuestions }
    })
  }

  /** A cue card takes its Part 3 questions out of the forecast with it. */
  public async removeQuestion(id: string): Promise<RemovedLinksDto> {
    const link = await this.forecastQuestionRepository.findById(id)
    if (!link) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.QUESTION_NOT_FOUND)
    const forecastId = String(link.forecastId)
    return await this.transactionRunner.run(async () => {
      const removedChildren =
        link.part === PART_KIND.TWO
          ? await this.forecastQuestionRepository.hardDeleteMany({ forecastId, parentId: String(link.questionId) })
          : 0
      const removed = await this.forecastQuestionRepository.hardDeleteMany({ _id: id })
      await this.forecastService.assertKeepsContent(forecastId)
      return { removedQuestions: removed + removedChildren }
    })
  }

  public async getList(query: ForecastQuestionQueryType, asAdmin: boolean) {
    await this.forecastService.assertReadable(query.forecastId, asAdmin)
    const hiddenTopicLinkIds = asAdmin ? [] : await this.forecastTopicService.findInactiveLinkIds(query.forecastId)
    if (query.forecastTopicId && hiddenTopicLinkIds.includes(query.forecastTopicId)) {
      throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.TOPIC_LINK_NOT_FOUND)
    }
    const { data, meta } = await this.forecastQuestionRepository.getList(query, !asAdmin, hiddenTopicLinkIds)
    return {
      data: asAdmin
        ? data.map((link: unknown) => this.forecastQuestionMapper.toAdminResponse(link))
        : this.forecastQuestionMapper.toResponseList(data),
      meta
    }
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
