import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { IForecastTopicRepository } from './forecast-topic.repository.interface'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ForecastTopicMapper } from './forecast-topic.mapper'
import { ForecastTopicQueryType } from './forecast-topic.type'
import { ForecastService } from '../forecast/forecast.service'
import { FORECAST_LIMITS, FORECAST_MESSAGES } from '../forecast/forecast.constants'
import { TopicService } from '../topic/topic.service'
import { TOPIC_STATUS } from '../topic/topic.constants'
import { FORECAST_TOPIC_TOKENS } from '~/modules/content/forecast-topic/forecast-topic.constants'

@singleton()
export class ForecastTopicService {
  constructor(
    @inject(FORECAST_TOPIC_TOKENS.IForecastTopicRepository)
    private readonly forecastTopicRepository: IForecastTopicRepository,
    private readonly forecastTopicMapper: ForecastTopicMapper,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly forecastService: ForecastService,
    private readonly topicService: TopicService
  ) {}

  public async importTopics(forecastId: string, topicIds: string[]) {
    await this.forecastService.assertExists(forecastId)
    await this.topicService.assertAllLinkable(topicIds)

    const links = await this.forecastTopicRepository.findMany({ forecastId }, { limit: FORECAST_LIMITS.TOPICS_MAX })
    const linked = new Set(links.map((link) => String(link.topicId)))
    if (topicIds.some((id) => linked.has(id))) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, FORECAST_MESSAGES.TOPIC_LINKED)
    }
    if (links.length + topicIds.length > FORECAST_LIMITS.TOPICS_MAX) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.TOO_MANY_TOPICS)
    }

    const lastOrder = Math.max(0, ...links.map((link) => link.order ?? 0))
    await this.transactionRunner.run(async () => {
      await this.forecastTopicRepository.bulkWrite(
        topicIds.map((topicId, index) => ({
          insertOne: { document: { forecastId, topicId, order: lastOrder + index + 1 } }
        }))
      )
    })
  }

  public async findLinkedTopicId(forecastId: string, forecastTopicId: string): Promise<string> {
    const link = await this.forecastTopicRepository.findOne({ _id: forecastTopicId, forecastId })
    if (!link) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.TOPIC_LINK_NOT_FOUND)
    return String(link.topicId)
  }

  public async findForecastId(id: string): Promise<string> {
    const link = await this.forecastTopicRepository.findById(id)
    if (!link) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.TOPIC_LINK_NOT_FOUND)
    return String(link.forecastId)
  }

  public async remove(id: string): Promise<void> {
    await this.forecastTopicRepository.hardDeleteMany({ _id: id })
  }

  public async getList(query: ForecastTopicQueryType, asAdmin: boolean) {
    await this.forecastService.assertReadable(query.forecastId, asAdmin)
    const result = await this.forecastTopicRepository.getList(query, !asAdmin)
    return {
      data: asAdmin
        ? result.data.map((link: any) => this.forecastTopicMapper.toAdminResponse(link))
        : this.forecastTopicMapper.toResponseList(result.data),
      meta: result.meta
    }
  }

  public async getDetails(id: string, asAdmin: boolean) {
    const forecastTopic = await this.forecastTopicRepository.findById(id, {
      populate: [
        { path: 'topicId', select: 'name slug status' },
        { path: 'forecastId', select: 'name slug' }
      ]
    })
    const hidden =
      !asAdmin && (forecastTopic?.topicId as { status?: string } | undefined)?.status === TOPIC_STATUS.INACTIVE
    if (!forecastTopic || hidden) throw new AppError(ERROR_CODES.NOT_FOUND, 'Forecast topic not found')
    const response = this.forecastTopicMapper.toResponse(forecastTopic)
    if (response.forecast) await this.forecastService.assertReadable(response.forecast.id, asAdmin)
    return response
  }

  public async getRandomTopics(forecastId: string, excludeTopicIds: string[], limit: number, minQuestions: number) {
    const topics = await this.forecastTopicRepository.getRandom(forecastId, excludeTopicIds, limit, minQuestions)
    if (topics.length < limit)
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.NOT_ENOUGH_CONTENT)
    return topics
  }

  public async findInactiveLinkIds(forecastId: string): Promise<string[]> {
    return await this.forecastTopicRepository.findInactiveLinkIds(forecastId)
  }
}
