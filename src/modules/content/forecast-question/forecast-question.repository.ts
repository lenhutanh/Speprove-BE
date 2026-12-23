import { BaseRepository } from '~/core/persistence/base.repository'
import { ForecastQuestion, ForecastQuestionType } from './forecast-question.model'
import { IForecastQuestionRepository } from './forecast-question.repository.interface'
import { singleton } from 'tsyringe'
import { PipelineStage, Types } from 'mongoose'
import { ForecastQuestionQueryType, OfferedQuestionRow } from './forecast-question.type'
import { PART_KIND, QUESTION_STATUS } from '../question/question.constants'
import { toEntity } from '~/core/persistence/entity.util'
import { listSort, searchCondition } from '~/core/persistence/list'
import { FORECAST_QUESTION_LIST } from './forecast-question.validation'

const offeredQuestion = (): PipelineStage.FacetPipelineStage[] => [
  {
    $lookup: {
      from: 'questions',
      localField: 'questionId',
      foreignField: '_id',
      pipeline: [{ $match: { status: QUESTION_STATUS.ACTIVE } }, { $project: { _id: 1 } }],
      as: 'offered'
    }
  },
  { $match: { offered: { $ne: [] } } }
]

const withQuestion = (row: any) => ({ ...toEntity(row), q: toEntity(row.q) })

@singleton()
export class ForecastQuestionRepository
  extends BaseRepository<ForecastQuestionType>
  implements IForecastQuestionRepository
{
  constructor() {
    super(ForecastQuestion)
  }

  public async listOffered(forecastId: string): Promise<OfferedQuestionRow[]> {
    const rows = await this.aggregate<Record<string, unknown>>([
      { $match: { forecastId: new Types.ObjectId(forecastId) } },
      {
        $lookup: {
          from: 'questions',
          localField: 'questionId',
          foreignField: '_id',
          pipeline: [{ $match: { status: QUESTION_STATUS.ACTIVE } }],
          as: 'question'
        }
      },
      { $unwind: '$question' },
      { $sort: { part: 1, order: 1, _id: 1 } },
      {
        $project: {
          questionId: 1,
          part: 1,
          content: '$question.content',
          topicId: '$question.topicId',
          parentId: '$question.parentId',
          difficulty: '$question.difficulty'
        }
      }
    ])
    return rows.map((row) => {
      const { id: linkId, ...question } = toEntity(row)
      return { ...question, linkId } as OfferedQuestionRow
    })
  }

  public async getRandomPart1Questions(forecastTopicId: string, limit: number): Promise<any> {
    const rows = await this.aggregate([
      { $match: { forecastTopicId: new Types.ObjectId(forecastTopicId), part: PART_KIND.ONE } },
      ...offeredQuestion(),
      { $sample: { size: limit } },
      { $sort: { order: 1 } },
      { $project: { _id: 1, forecastTopicId: 1, questionId: 1, part: 1 } }
    ])
    return rows.map(toEntity)
  }

  public async getRandomPart2Question(
    forecastId: string,
    excludeQuestionIds: string[],
    minPart3Questions: number
  ): Promise<any> {
    const forecastObjectId = new Types.ObjectId(forecastId)
    const rows = await this.aggregate([
      {
        $match: {
          forecastId: forecastObjectId,
          part: PART_KIND.TWO,
          questionId: { $nin: excludeQuestionIds.map((id) => new Types.ObjectId(id)) }
        }
      },
      ...offeredQuestion(),
      {
        $lookup: {
          from: 'forecastquestions',
          localField: 'questionId',
          foreignField: 'parentId',
          pipeline: [
            { $match: { forecastId: forecastObjectId, part: PART_KIND.THREE } },
            ...offeredQuestion(),
            { $count: 'total' }
          ],
          as: 'offeredCount'
        }
      },
      { $match: { 'offeredCount.0.total': { $gte: minPart3Questions } } },
      { $sample: { size: 1 } },
      { $project: { _id: 1, questionId: 1, part: 1 } }
    ])
    return rows.length > 0 ? toEntity(rows[0]) : null
  }

  public async orderStats(
    forecastId: string,
    part: number,
    scope: { forecastTopicId?: string; parentIds?: string[] }
  ): Promise<Map<string, { count: number; lastOrder: number }>> {
    const match: Record<string, unknown> = { forecastId: new Types.ObjectId(forecastId), part }
    if (scope.forecastTopicId) match.forecastTopicId = new Types.ObjectId(scope.forecastTopicId)
    if (scope.parentIds) match.parentId = { $in: scope.parentIds.map((id) => new Types.ObjectId(id)) }
    const rows = await this.aggregate<{ _id: Types.ObjectId | null; count: number; lastOrder: number }>([
      { $match: match },
      {
        $group: {
          _id: part === PART_KIND.THREE ? '$parentId' : null,
          count: { $sum: 1 },
          lastOrder: { $max: '$order' }
        }
      }
    ])
    return new Map(rows.map((row) => [row._id ? String(row._id) : '', { count: row.count, lastOrder: row.lastOrder }]))
  }

  public async findNeighbours(
    link: {
      forecastId: string
      part: number
      order: number
      forecastTopicId?: string
      parentId?: string
      category?: string
    },
    onlyActive: boolean
  ): Promise<{ prev: { id: string; content: string } | null; next: { id: string; content: string } | null }> {
    const match: Record<string, unknown> = { forecastId: new Types.ObjectId(link.forecastId), part: link.part }
    if (link.forecastTopicId) match.forecastTopicId = new Types.ObjectId(link.forecastTopicId)
    if (link.parentId) match.parentId = new Types.ObjectId(link.parentId)
    const questionMatch: Record<string, unknown> = {}
    if (link.category) questionMatch['q.category'] = link.category
    if (onlyActive) questionMatch['q.status'] = QUESTION_STATUS.ACTIVE
    const side = (order: Record<string, number>, direction: 1 | -1): PipelineStage.FacetPipelineStage[] => [
      { $match: { order } },
      { $sort: { order: direction } },
      { $lookup: { from: 'questions', localField: 'questionId', foreignField: '_id', as: 'q' } },
      { $unwind: '$q' },
      { $match: questionMatch },
      { $limit: 1 },
      { $project: { _id: 1, content: '$q.content' } }
    ]
    type Row = { _id: Types.ObjectId; content: string }
    const [row] = await this.aggregate<{ prev: Row[]; next: Row[] }>([
      { $match: match },
      { $facet: { prev: side({ $lt: link.order }, -1), next: side({ $gt: link.order }, 1) } }
    ])
    const toNeighbour = (item?: Row) => (item ? { id: String(item._id), content: item.content } : null)
    return { prev: toNeighbour(row?.prev[0]), next: toNeighbour(row?.next[0]) }
  }

  public async getRandomPart3Questions(forecastId: string, parentId: string, limit: number): Promise<any> {
    const rows = await this.aggregate([
      {
        $match: {
          forecastId: new Types.ObjectId(forecastId),
          part: PART_KIND.THREE,
          parentId: new Types.ObjectId(parentId)
        }
      },
      ...offeredQuestion(),
      { $sample: { size: limit } },
      { $sort: { order: 1 } },
      { $project: { _id: 1, questionId: 1, part: 1 } }
    ])
    return rows.map(toEntity)
  }

  public async getList(
    query: ForecastQuestionQueryType,
    onlyActive: boolean,
    hiddenTopicLinkIds: string[]
  ): Promise<any> {
    const { page, limit, search, forecastId, forecastTopicId, part, parentId, category } = query

    const pipeline: PipelineStage[] = []

    const initialMatch: any = { forecastId: new Types.ObjectId(forecastId) }
    if (part) initialMatch.part = part
    if (parentId) initialMatch.parentId = new Types.ObjectId(parentId)
    if (forecastTopicId) {
      initialMatch.forecastTopicId = new Types.ObjectId(forecastTopicId)
    } else if (hiddenTopicLinkIds.length > 0) {
      initialMatch.forecastTopicId = { $nin: hiddenTopicLinkIds.map((id) => new Types.ObjectId(id)) }
    }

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
    if (onlyActive) pipeline.push({ $match: { 'q.status': QUESTION_STATUS.ACTIVE } })
    if (onlyActive && (!part || part === PART_KIND.THREE)) {
      pipeline.push(
        {
          $lookup: {
            from: 'questions',
            localField: 'parentId',
            foreignField: '_id',
            pipeline: [{ $match: { status: QUESTION_STATUS.INACTIVE } }, { $project: { _id: 1 } }],
            as: 'inactiveParent'
          }
        },
        { $match: { inactiveParent: [] } },
        { $unset: 'inactiveParent' }
      )
    }

    if (category) pipeline.push({ $match: { 'q.category': category } })
    const searchMatch = searchCondition(FORECAST_QUESTION_LIST, search)
    if (searchMatch) pipeline.push({ $match: searchMatch })

    if (part === PART_KIND.TWO) {
      const activeOnly: NonNullable<PipelineStage.Lookup['$lookup']['pipeline']> = onlyActive
        ? [
            {
              $lookup: {
                from: 'questions',
                localField: 'questionId',
                foreignField: '_id',
                pipeline: [{ $match: { status: QUESTION_STATUS.ACTIVE } }, { $project: { _id: 1 } }],
                as: 'active'
              }
            },
            { $match: { active: { $ne: [] } } }
          ]
        : []
      pipeline.push(
        {
          $lookup: {
            from: 'forecastquestions',
            localField: 'questionId',
            foreignField: 'parentId',
            pipeline: [
              { $match: { forecastId: new Types.ObjectId(forecastId), part: PART_KIND.THREE } },
              ...activeOnly,
              { $count: 'total' }
            ],
            as: 'part3'
          }
        },
        { $set: { part3Count: { $ifNull: [{ $first: '$part3.total' }, 0] } } },
        { $unset: 'part3' }
      )
    }

    pipeline.push({ $sort: listSort(FORECAST_QUESTION_LIST, query).sort })

    const result = await this.aggregatePage<any>(pipeline, page, limit)
    return { ...result, data: result.data.map(withQuestion) }
  }
}
