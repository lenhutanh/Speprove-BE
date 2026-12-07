import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { IForecastTopicRepository } from './forecast-topic.repository.interface'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { ForecastTopicMapper } from './forecast-topic.mapper'
import { ForecastTopicQueryType } from './forecast-topic.type'

@singleton()
export class ForecastTopicService {
  constructor(
    @inject(TOKENS.IForecastTopicRepository)
    private readonly forecastTopicRepository: IForecastTopicRepository,
    private readonly forecastTopicMapper: ForecastTopicMapper,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async importTopics(forecastId: string, topicIds: string[]) {
    await this.transactionRunner.run(async () => {
      await this.forecastTopicRepository.hardDeleteMany({
        forecastId,
        topicId: { $nin: topicIds }
      })

      const ops = topicIds.map((id, index) => ({
        updateOne: {
          filter: {
            forecastId,
            topicId: id
          },
          update: {
            $set: { order: index }
          },
          upsert: true
        }
      }))

      if (ops.length > 0) {
        await this.forecastTopicRepository.bulkWrite(ops)
      }
    })
  }

  public async getList(query: ForecastTopicQueryType) {
    const result = await this.forecastTopicRepository.getList(query)
    return { data: this.forecastTopicMapper.toResponseList(result.data), meta: result.meta }
  }

  public async getDetails(id: string) {
    const forecastTopic = await this.forecastTopicRepository.findById(id, {
      populate: [
        { path: 'topicId', select: 'name slug' },
        { path: 'forecastId', select: 'name slug' }
      ]
    })
    if (!forecastTopic) throw new AppError(ERROR_CODES.NOT_FOUND, 'Forecast topic not found')
    return this.forecastTopicMapper.toResponse(forecastTopic)
  }

  public async getRandomTopics(forecastId: string, excludeIds: string[], limit: number) {
    return await this.forecastTopicRepository.getRandom(forecastId, excludeIds, limit)
  }
}
