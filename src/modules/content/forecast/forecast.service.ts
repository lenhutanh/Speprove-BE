import {
  CreateForecastBodyType,
  ForecastAdminQueryType,
  ForecastQueryType,
  ImportForecastBodyType,
  SetForecastStatusBodyType,
  UpdateForecastBodyType
} from '~/modules/content/forecast/forecast.type'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IForecastRepository } from './forecast.repository.interface'
import { AppError } from '~/core/errors/app.error'
import { ForecastMapper } from './forecast.mapper'
import { ForecastPeriodStatusDto } from './forecast.dto'
import { forecastPeriodAt, forecastPeriodName, forecastPeriodSlug, forecastPeriodStatus } from './forecast.util'
import { FORECAST_LIMITS, FORECAST_MESSAGES, FORECAST_STATUS, FORECAST_STATUS_FLOW } from './forecast.constants'
import { FORECAST_ADMIN_LIST, FORECAST_LIST } from './forecast.validation'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Entity } from '~/core/persistence/entity.util'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import type { ForecastType } from './forecast.model'
import { TopicService } from '../topic/topic.service'
import { QuestionService } from '../question/question.service'
import { IForecastTopicRepository } from '~/modules/content/forecast-topic/forecast-topic.repository.interface'
import { IForecastQuestionRepository } from '~/modules/content/forecast-question/forecast-question.repository.interface'
import { PART_KIND } from '~/modules/content/question/question.constants'
import { FILE_PURPOSE, FileService } from '~/modules/file/public'
import { FORECAST_TOKENS } from '~/modules/content/forecast/forecast.constants'
import { FORECAST_TOPIC_TOKENS } from '~/modules/content/forecast-topic/forecast-topic.constants'
import { FORECAST_QUESTION_TOKENS } from '~/modules/content/forecast-question/forecast-question.constants'

@singleton()
export class ForecastService {
  constructor(
    @inject(FORECAST_TOKENS.IForecastRepository) private readonly forecastRepository: IForecastRepository,
    private readonly forecastMapper: ForecastMapper,
    private readonly topicService: TopicService,
    private readonly questionService: QuestionService,
    @inject(FORECAST_TOPIC_TOKENS.IForecastTopicRepository)
    private readonly forecastTopicRepository: IForecastTopicRepository,
    @inject(FORECAST_QUESTION_TOKENS.IForecastQuestionRepository)
    private readonly forecastQuestionRepository: IForecastQuestionRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly fileService: FileService
  ) {}
  public async createNew(userId: string, data: CreateForecastBodyType) {
    await this.assertPeriodFree(data.quarter, data.year)

    const name = forecastPeriodName(data.quarter, data.year)
    const forecast = await this.transactionRunner.run(async () => {
      if (data.thumbnailId) {
        await this.fileService.claimFiles(userId, FILE_PURPOSE.FORECAST_THUMBNAIL, [data.thumbnailId])
      }
      return await this.forecastRepository.create({ ...data, name, slug: forecastPeriodSlug(data.quarter, data.year) })
    })
    const [response] = await this.toResponses([forecast])
    return response
  }

  public async update(userId: string, id: string, data: UpdateForecastBodyType) {
    const current = await this.findById(id)
    const oldThumbnailId = current.thumbnailId ? String(current.thumbnailId) : null
    const changesThumbnail = data.thumbnailId !== undefined && data.thumbnailId !== oldThumbnailId
    const quarter = data.quarter ?? current.quarter
    const year = data.year ?? current.year
    const changesPeriod = quarter !== current.quarter || year !== current.year
    if (changesPeriod) await this.assertPeriodFree(quarter, year, id)

    const forecast = await this.transactionRunner.run(async () => {
      if (changesThumbnail && data.thumbnailId) {
        await this.fileService.claimFiles(userId, FILE_PURPOSE.FORECAST_THUMBNAIL, [data.thumbnailId])
      }
      if (changesThumbnail && oldThumbnailId) await this.fileService.markDeleted([oldThumbnailId])
      const slug = changesPeriod ? { slug: forecastPeriodSlug(quarter, year) } : {}
      return await this.forecastRepository.updateById(id, { $set: { ...data, ...slug } })
    })
    if (!forecast) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.NOT_FOUND)
    const [response] = await this.toResponses([forecast])
    return response
  }

  public async setStatus(id: string, { status }: SetForecastStatusBodyType) {
    const current = await this.findById(id)
    if (!FORECAST_STATUS_FLOW[current.status].includes(status)) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.STATUS_CHANGE)
    }
    if (
      status === FORECAST_STATUS.PUBLISHED &&
      (await this.forecastQuestionRepository.count({ forecastId: id })) === 0
    ) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.PUBLISH_EMPTY)
    }

    const forecast = await this.forecastRepository.updateOne({ _id: id, status: current.status }, { $set: { status } })
    if (!forecast) throw new AppError(ERROR_CODES.CONFLICT, FORECAST_MESSAGES.STATUS_CHANGE)
    const [response] = await this.toResponses([forecast])
    return response
  }

  public async delete(id: string) {
    const current = await this.findById(id)
    if (current.status !== FORECAST_STATUS.DRAFT) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, FORECAST_MESSAGES.DELETE_DRAFT_ONLY)
    }

    await this.transactionRunner.run(async () => {
      const deleted = await this.forecastRepository.hardDeleteMany({ _id: id, status: FORECAST_STATUS.DRAFT })
      if (deleted === 0) throw new AppError(ERROR_CODES.CONFLICT, FORECAST_MESSAGES.DELETE_DRAFT_ONLY)
      await this.forecastTopicRepository.hardDeleteMany({ forecastId: id })
      await this.forecastQuestionRepository.hardDeleteMany({ forecastId: id })
      if (current.thumbnailId) await this.fileService.markDeleted([String(current.thumbnailId)])
    })
  }

  public async getList(query: ForecastQueryType) {
    const { data, meta } = await this.forecastRepository.list(FORECAST_LIST, query, {
      status: FORECAST_STATUS.PUBLISHED
    })
    return { data: await this.toResponses(data), meta }
  }

  public async listAll(query: ForecastAdminQueryType) {
    const { data, meta } = await this.forecastRepository.list(FORECAST_ADMIN_LIST, query)
    return { data: await this.toResponses(data), meta }
  }

  public async getDetails(id: string, asAdmin: boolean) {
    const forecast = await this.findReadable(id, asAdmin)
    const [response] = await this.toResponses([forecast])
    return response
  }

  public async assertExists(id: string): Promise<void> {
    await this.findById(id)
  }

  public async assertReadable(id: string, asAdmin: boolean): Promise<void> {
    await this.findReadable(id, asAdmin)
  }

  public async findById(id: string) {
    const forecast = await this.forecastRepository.findById(id)
    if (!forecast) throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.NOT_FOUND)
    return forecast
  }

  public async getCurrentActiveForecast() {
    const forecast = await this.findLatestPublished()
    if (!forecast) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'No active forecast is currently available')
    }

    return forecast
  }

  public async getPeriodStatus(): Promise<ForecastPeriodStatusDto> {
    const latest = await this.findLatestPublished()
    const current = forecastPeriodAt(new Date())
    const published = latest && { quarter: latest.quarter, year: latest.year }
    return { status: forecastPeriodStatus(published, current), current, published }
  }

  public async importForecast({ quarter, year, part1, part23 }: ImportForecastBodyType) {
    const name = forecastPeriodName(quarter, year)
    const forecast = await this.transactionRunner.run(async () => {
      const forecast = (await this.forecastRepository.updateOne(
        { quarter, year },
        { $setOnInsert: { name, slug: forecastPeriodSlug(quarter, year), status: FORECAST_STATUS.DRAFT } },
        { upsert: true }
      )) as Entity<ForecastType>

      const topics = await this.topicService.findOrCreateMany(
        part1.map((item) => ({ name: item.topicName, difficulty: item.difficulty }))
      )
      const topicLinkIds = await this.syncTopicLinks(
        forecast.id,
        topics.map((topic) => topic.id)
      )

      const part1Rows = part1.flatMap((item, index) =>
        item.questions.map((content, order) => ({ topicId: topics[index].id, content, order: order + 1 }))
      )
      const part1Questions = await this.questionService.findOrCreateMany(
        part1Rows.map(({ topicId, content }) => ({ part: PART_KIND.ONE, topicId, content }))
      )

      const cueCards = await this.questionService.findOrCreateMany(
        part23.map((item) => ({
          part: PART_KIND.TWO,
          content: item.cueCard,
          category: item.category,
          difficulty: item.difficulty,
          bulletPoints: item.bullets
        }))
      )

      const part3Rows = part23.flatMap((item, index) =>
        item.part3Questions.map((content, order) => ({ parentId: cueCards[index].id, content, order: order + 1 }))
      )
      const part3Questions = await this.questionService.findOrCreateMany(
        part3Rows.map(({ parentId, content }) => ({ part: PART_KIND.THREE, parentId, content }))
      )

      await this.syncQuestionLinks(forecast.id, [
        ...part1Rows.map((row, index) => ({
          questionId: part1Questions[index].id,
          part: PART_KIND.ONE,
          order: row.order,
          forecastTopicId: topicLinkIds.get(row.topicId)
        })),
        ...cueCards.map((cueCard, index) => ({ questionId: cueCard.id, part: PART_KIND.TWO, order: index + 1 })),
        ...part3Rows.map((row, index) => ({
          questionId: part3Questions[index].id,
          part: PART_KIND.THREE,
          order: row.order,
          parentId: row.parentId
        }))
      ])

      return forecast
    })

    const [response] = await this.toResponses([forecast])
    return response
  }

  public async findLatestPublished(): Promise<Entity<ForecastType> | null> {
    return await this.forecastRepository.findOne(
      { status: FORECAST_STATUS.PUBLISHED },
      { sort: { year: -1, quarter: -1 } }
    )
  }

  public async listAnalyzable(): Promise<Entity<ForecastType>[]> {
    return await this.forecastRepository.findMany(
      { status: { $in: [FORECAST_STATUS.PUBLISHED, FORECAST_STATUS.ARCHIVED] } },
      { sort: { year: -1, quarter: -1 }, limit: 100 }
    )
  }

  private async findReadable(id: string, asAdmin: boolean) {
    const forecast = await this.forecastRepository.findById(id)
    if (!forecast || (forecast.status === FORECAST_STATUS.DRAFT && !asAdmin)) {
      throw new AppError(ERROR_CODES.NOT_FOUND, FORECAST_MESSAGES.NOT_FOUND)
    }
    return forecast
  }

  private async assertPeriodFree(quarter: number, year: number, ownId?: string) {
    const holder = await this.forecastRepository.findOne({ quarter, year })
    if (holder && holder.id !== ownId) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, FORECAST_MESSAGES.PERIOD_TAKEN)
  }

  private async toResponses(forecasts: Entity<ForecastType>[]) {
    const thumbnailIds = forecasts.flatMap((forecast) => (forecast.thumbnailId ? [String(forecast.thumbnailId)] : []))
    const urls = await this.fileService.getPublicUrls(thumbnailIds)
    return forecasts.map((forecast) =>
      this.forecastMapper.toResponse(forecast, urls.get(String(forecast.thumbnailId)) ?? null)
    )
  }

  private async syncTopicLinks(forecastId: string, topicIds: string[]): Promise<Map<string, string>> {
    if (topicIds.length > 0) {
      await this.forecastTopicRepository.bulkWrite(
        topicIds.map((topicId, index) => ({
          updateOne: { filter: { forecastId, topicId }, update: { $set: { order: index + 1 } }, upsert: true }
        }))
      )
    }
    await this.forecastTopicRepository.hardDeleteMany({ forecastId, topicId: { $nin: topicIds } })
    const links = await this.forecastTopicRepository.findMany({ forecastId }, { limit: FORECAST_LIMITS.TOPICS_MAX })
    return new Map(links.map((link) => [String(link.topicId), link.id]))
  }

  private async syncQuestionLinks(
    forecastId: string,
    links: { questionId: string; part: number; order: number; forecastTopicId?: string; parentId?: string }[]
  ): Promise<void> {
    if (links.length > 0) {
      await this.forecastQuestionRepository.bulkWrite(
        links.map(({ questionId, ...fields }) => ({
          updateOne: { filter: { forecastId, questionId }, update: { $set: fields }, upsert: true }
        }))
      )
    }
    await this.forecastQuestionRepository.hardDeleteMany({
      forecastId,
      questionId: { $nin: links.map((link) => link.questionId) }
    })
  }
}
