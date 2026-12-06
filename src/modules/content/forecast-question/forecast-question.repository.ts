import { BaseRepository } from '~/core/persistence/base.repository'
import { ForecastQuestion, ForecastQuestionType } from './forecast-question.model'
import { IForecastQuestionRepository } from './forecast-question.repository.interface'
import { singleton } from 'tsyringe'
import { PipelineStage, Types } from 'mongoose'
import { ForecastQuestionQueryType } from './forecast-question.type'
import { PART_KIND } from '../question/question.constants'
import { PART_GROUP } from '../forecast/forecast.constants'
import { toEntity } from '~/core/persistence/entity.util'
import { listSort, searchCondition } from '~/core/persistence/list'
import { FORECAST_QUESTION_LIST } from './forecast-question.validation'

const withQuestion = (row: any) => ({ ...toEntity(row), q: toEntity(row.q) })

@singleton()
export class ForecastQuestionRepository
  extends BaseRepository<ForecastQuestionType>
  implements IForecastQuestionRepository
{
  constructor() {
    super(ForecastQuestion)
  }

  public async getRandomPart1Questions(forecastTopicId: string, limit: number): Promise<any> {
    const pipeline: PipelineStage[] = [
      {
        $match: {
          forecastTopicId: new Types.ObjectId(forecastTopicId),
          part: PART_KIND.ONE
        }
      },
      {
        $sample: { size: limit }
      },
      {
        $sort: { order: 1 }
      },
      {
        $project: { _id: 1, forecastTopicId: 1, questionId: 1, part: 1 }
      }
    ]
    const rows = await this.aggregate(pipeline)
    return rows.map(toEntity)
  }

  public async getRandomPart2Question(forecastId: string, excludeIds: string[]): Promise<any> {
    const excludeObjectIds = excludeIds.map((id) => new Types.ObjectId(id))
    const pipeline: PipelineStage[] = [
      {
        $match: {
          forecastId: new Types.ObjectId(forecastId),
          part: PART_KIND.TWO,
          _id: { $nin: excludeObjectIds }
        }
      },
      {
        $sample: { size: 1 }
      },
      {
        $project: { _id: 1, questionId: 1, part: 1 }
      }
    ]
    const result = await this.aggregate(pipeline)
    return result.length > 0 ? toEntity(result[0]) : null
  }

  public async getRandomPart3Questions(forecastId: string, parentId: string, limit: number): Promise<any> {
    const pipeline: PipelineStage[] = [
      {
        $match: {
          forecastId: new Types.ObjectId(forecastId),
          part: PART_KIND.THREE
        }
      },
      {
        $lookup: {
          from: 'questions',
          localField: 'questionId',
          foreignField: '_id',
          pipeline: [{ $match: { parentId: new Types.ObjectId(parentId) } }],
          as: 'question'
        }
      },
      { $match: { question: { $ne: [] } } },
      { $sample: { size: limit } },
      {
        $sort: { order: 1 }
      },
      {
        $project: { _id: 1, questionId: 1, part: 1 }
      }
    ]
    const rows = await this.aggregate(pipeline)
    return rows.map(toEntity)
  }

  public async getList(query: ForecastQuestionQueryType): Promise<any> {
    const { page, limit, search, forecastId, forecastTopicId, part, category } = query

    const pipeline: PipelineStage[] = []

    const initialMatch: any = { forecastId: new Types.ObjectId(forecastId) }
    if (forecastTopicId) initialMatch.forecastTopicId = new Types.ObjectId(forecastTopicId)

    pipeline.push({ $match: initialMatch })

    pipeline.push(
      {
        $lookup: {
          from: 'questions',
          localField: 'questionId',
          foreignField: '_id',
          as: 'q'
        }
      },
      { $unwind: '$q' }
    )

    if (part) {
      const partMapping = {
        [PART_GROUP.PART1]: [1],
        [PART_GROUP.PART23]: [2]
      }
      pipeline.push({ $match: { 'q.part': { $in: partMapping[part] } } })
    }

    pipeline.push({
      $lookup: {
        from: 'forecastquestions',
        let: { p2_id: '$questionId', f_id: '$forecastId' },
        pipeline: [
          { $match: { $expr: { $eq: ['$forecastId', '$$f_id'] } } },
          {
            $lookup: {
              from: 'questions',
              localField: 'questionId',
              foreignField: '_id',
              as: 'q'
            }
          },
          { $unwind: '$q' },
          { $match: { $expr: { $eq: ['$q.parentId', '$$p2_id'] } } }
        ],
        as: 'followUpForecastQuestions'
      }
    })

    if (category) pipeline.push({ $match: { 'q.category': category } })
    const searchMatch = searchCondition(FORECAST_QUESTION_LIST, search)
    if (searchMatch) pipeline.push({ $match: searchMatch })

    pipeline.push({ $sort: listSort(FORECAST_QUESTION_LIST, query).sort })

    const result = await this.aggregatePage<any>(pipeline, page, limit)
    const data = result.data.map((row: any) => ({
      ...withQuestion(row),
      followUpForecastQuestions: row.followUpForecastQuestions.map(withQuestion)
    }))
    return { ...result, data }
  }
}
