import { BaseRepository } from '~/core/persistence/base.repository'
import { ForecastTopic, ForecastTopicType } from './forecast-topic.model'
import { IForecastTopicRepository } from './forecast-topic.repository.interface'
import { singleton } from 'tsyringe'
import { PipelineStage, Types } from 'mongoose'
import { ForecastTopicQueryType } from './forecast-topic.type'
import { toEntity } from '~/core/persistence/entity.util'
import { listSort, searchCondition } from '~/core/persistence/list'
import { difficultyFilter } from '../content-difficulty.util'
import { FORECAST_TOPIC_LIST } from './forecast-topic.validation'
import { TOPIC_STATUS } from '../topic/topic.constants'
import { PART_KIND, QUESTION_STATUS } from '../question/question.constants'

const withTopic = (row: any) => ({ ...toEntity(row), topicId: toEntity(row.topicId) })

@singleton()
export class ForecastTopicRepository extends BaseRepository<ForecastTopicType> implements IForecastTopicRepository {
  constructor() {
    super(ForecastTopic)
  }

  public async getRandom(
    forecastId: string,
    excludeTopicIds: string[],
    limit: number,
    minQuestions: number
  ): Promise<any> {
    const rows = await this.aggregate([
      {
        $match: {
          forecastId: new Types.ObjectId(forecastId),
          topicId: { $nin: excludeTopicIds.map((id) => new Types.ObjectId(id)) }
        }
      },
      {
        $lookup: {
          from: 'topics',
          localField: 'topicId',
          foreignField: '_id',
          pipeline: [{ $match: { status: TOPIC_STATUS.ACTIVE } }],
          as: 'topicId'
        }
      },
      { $unwind: '$topicId' },
      {
        $lookup: {
          from: 'forecastquestions',
          localField: '_id',
          foreignField: 'forecastTopicId',
          pipeline: [
            { $match: { part: PART_KIND.ONE } },
            {
              $lookup: {
                from: 'questions',
                localField: 'questionId',
                foreignField: '_id',
                pipeline: [{ $match: { status: QUESTION_STATUS.ACTIVE } }, { $project: { _id: 1 } }],
                as: 'offered'
              }
            },
            { $match: { offered: { $ne: [] } } },
            { $count: 'total' }
          ],
          as: 'offeredCount'
        }
      },
      { $match: { 'offeredCount.0.total': { $gte: minQuestions } } },
      { $sample: { size: limit } },
      { $unset: 'offeredCount' }
    ])
    return rows.map(withTopic)
  }

  public async getList(query: ForecastTopicQueryType, onlyActive: boolean): Promise<any> {
    const { page, limit, search, forecastId, topicId, difficulty } = query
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
    if (onlyActive) pipeline.push({ $match: { 'topicId.status': TOPIC_STATUS.ACTIVE } })

    if (difficulty && !onlyActive) pipeline.push({ $match: { 'topicId.difficulty': difficultyFilter(difficulty) } })

    const searchMatch = searchCondition(FORECAST_TOPIC_LIST, search)
    if (searchMatch) pipeline.push({ $match: searchMatch })

    if (!onlyActive) {
      pipeline.push(
        {
          $lookup: {
            from: 'forecastquestions',
            localField: '_id',
            foreignField: 'forecastTopicId',
            pipeline: [{ $project: { _id: 1 } }],
            as: 'questions'
          }
        },
        { $set: { questionCount: { $size: '$questions' } } },
        { $unset: 'questions' }
      )
    }

    pipeline.push({ $sort: listSort(FORECAST_TOPIC_LIST, query).sort })

    const result = await this.aggregatePage(pipeline, page, limit)
    return { ...result, data: result.data.map(withTopic) }
  }

  public async countByForecast(forecastIds: string[]): Promise<Map<string, number>> {
    const rows = await this.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { forecastId: { $in: forecastIds.map((id) => new Types.ObjectId(id)) } } },
      { $group: { _id: '$forecastId', count: { $sum: 1 } } }
    ])
    return new Map(rows.map((row) => [String(row._id), row.count]))
  }

  public async findInactiveLinkIds(forecastId: string): Promise<string[]> {
    const rows = await this.aggregate<{ _id: Types.ObjectId }>([
      { $match: { forecastId: new Types.ObjectId(forecastId) } },
      {
        $lookup: {
          from: 'topics',
          localField: 'topicId',
          foreignField: '_id',
          pipeline: [{ $match: { status: TOPIC_STATUS.INACTIVE } }, { $project: { _id: 1 } }],
          as: 'inactive'
        }
      },
      { $match: { inactive: { $ne: [] } } },
      { $project: { _id: 1 } }
    ])
    return rows.map((row) => String(row._id))
  }
}
