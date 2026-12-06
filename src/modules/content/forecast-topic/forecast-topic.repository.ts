import { BaseRepository } from '~/core/persistence/base.repository'
import { ForecastTopic, ForecastTopicType } from './forecast-topic.model'
import { IForecastTopicRepository } from './forecast-topic.repository.interface'
import { singleton } from 'tsyringe'
import { PipelineStage, Types } from 'mongoose'
import { ForecastTopicQueryType } from './forecast-topic.type'
import { toEntity } from '~/core/persistence/entity.util'
import { listSort, searchCondition } from '~/core/persistence/list'
import { FORECAST_TOPIC_LIST } from './forecast-topic.validation'

const withTopic = (row: any) => ({ ...toEntity(row), topicId: toEntity(row.topicId) })

@singleton()
export class ForecastTopicRepository extends BaseRepository<ForecastTopicType> implements IForecastTopicRepository {
  constructor() {
    super(ForecastTopic)
  }

  public async getRandom(forecastId: string, excludeIds: string[], limit: number): Promise<any> {
    const excludeObjectIds = excludeIds.map((id) => new Types.ObjectId(id))

    const pipeline: PipelineStage[] = [
      {
        $match: {
          forecastId: new Types.ObjectId(forecastId),
          _id: { $nin: excludeObjectIds }
        }
      },
      {
        $sample: { size: limit }
      },
      {
        $lookup: {
          from: 'topics',
          localField: 'topicId',
          foreignField: '_id',
          as: 'topicId'
        }
      },
      {
        $unwind: '$topicId'
      }
    ]

    const rows = await this.aggregate(pipeline)
    return rows.map(withTopic)
  }

  public async getList(query: ForecastTopicQueryType): Promise<any> {
    const { page, limit, search, forecastId, topicId } = query
    const pipeline: PipelineStage[] = [
      {
        $match: {
          forecastId: new Types.ObjectId(forecastId)
        }
      }
    ]

    if (topicId) {
      pipeline.push({ $match: { topicId: new Types.ObjectId(topicId) } })
    }

    pipeline.push(
      {
        $lookup: {
          from: 'topics',
          localField: 'topicId',
          foreignField: '_id',
          as: 'topicId'
        }
      },
      { $unwind: '$topicId' }
    )

    const searchMatch = searchCondition(FORECAST_TOPIC_LIST, search)
    if (searchMatch) pipeline.push({ $match: searchMatch })

    pipeline.push({ $sort: listSort(FORECAST_TOPIC_LIST, query).sort })

    const result = await this.aggregatePage(pipeline, page, limit)
    return { ...result, data: result.data.map(withTopic) }
  }
}
