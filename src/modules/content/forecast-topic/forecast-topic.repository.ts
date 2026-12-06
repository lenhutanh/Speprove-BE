import { BaseRepository } from '~/core/persistence/base.repository'
import { MAX_PAGE_LIMIT } from '~/core/persistence/base.repository.interface'
import { ForecastTopic, ForecastTopicType } from './forecast-topic.model'
import { IForecastTopicRepository } from './forecast-topic.repository.interface'
import { singleton } from 'tsyringe'
import { PipelineStage, Types } from 'mongoose'
import { ForecastTopicQueryType } from './forecast-topic.type'
import { toEntity } from '~/core/persistence/entity.util'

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
    const { page, limit, search, forecastId, topicId, sortOrder } = query ?? {}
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

    if (search) {
      pipeline.push({
        $match: {
          'topicId.name': { $regex: search, $options: 'i' }
        }
      })
    }

    const sortDirection = sortOrder === 'desc' ? -1 : 1
    pipeline.push({ $sort: { ['order']: sortDirection } })

    const result = await this.paginateAggregate(pipeline, page, limit)
    return { ...result, data: result.data.map(withTopic) }
  }

  private async paginateAggregate(pipeline: PipelineStage[], page: number = 1, limit: number = 10) {
    const safeLimit = Math.min(limit, MAX_PAGE_LIMIT)
    const safePage = Math.max(page, 1)
    const [result] = await this.aggregate([
      ...pipeline,
      {
        $facet: {
          data: [{ $skip: (safePage - 1) * safeLimit }, { $limit: safeLimit }],
          metadata: [{ $count: 'total' }]
        }
      }
    ])
    const total = result.metadata[0]?.total ?? 0
    const totalPages = Math.max(1, Math.ceil(total / safeLimit))
    return {
      data: result.data,
      pagination: {
        page: safePage,
        limit: safeLimit,
        total,
        totalPages,
        hasNext: safePage < totalPages,
        hasPrev: safePage > 1
      }
    }
  }
}
