import { Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity, toEntity } from '~/core/persistence/entity.util'
import { QUESTION_STATUS } from '../question/question.constants'
import { Topic, TopicType } from './topic.model'
import { ITopicRepository } from './topic.repository.interface'

export class TopicRepository extends BaseRepository<TopicType> implements ITopicRepository {
  constructor() {
    super(Topic)
  }

  public async findBySlugs(slugs: string[]): Promise<Entity<TopicType>[]> {
    const topics = await this.model.find({ slug: { $in: slugs } }).lean<TopicType[]>()
    return topics.map((topic) => toEntity(topic))
  }

  public async countActiveQuestions(ids: string[]): Promise<Map<string, number>> {
    const rows = await this.aggregate<{ _id: Types.ObjectId; questions: { total: number }[] }>([
      { $match: { _id: { $in: ids.map((id) => new Types.ObjectId(id)) } } },
      {
        $lookup: {
          from: 'questions',
          localField: '_id',
          foreignField: 'topicId',
          pipeline: [{ $match: { status: QUESTION_STATUS.ACTIVE } }, { $count: 'total' }],
          as: 'questions'
        }
      },
      { $project: { questions: 1 } }
    ])
    return new Map(rows.map((row) => [String(row._id), row.questions[0]?.total ?? 0]))
  }
}
