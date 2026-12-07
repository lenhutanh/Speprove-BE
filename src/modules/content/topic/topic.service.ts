import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITopicRepository } from './topic.repository.interface'
import { CreateTopicBodyType, TopicsQueryType, UpdateTopicBodyType } from './topic.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { TopicMapper } from './topic.mapper'
import { generateSlug } from '~/core/utils/slugify.util'
import { TOPIC_LIST } from './topic.validation'

@singleton()
export class TopicService {
  constructor(
    @inject(TOKENS.ITopicRepository) private readonly topicRepository: ITopicRepository,
    private readonly topicMapper: TopicMapper
  ) {}
  public async createNew(data: CreateTopicBodyType) {
    const slug = generateSlug(data.name)

    const existed = await this.topicRepository.findOne({ slug })
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Topic already exists')
    }

    const topic = await this.topicRepository.create({ ...data, slug })
    return this.topicMapper.toResponse(topic)
  }

  public async findOrCreate(data: CreateTopicBodyType) {
    const slug = generateSlug(data.name)

    const existed = await this.topicRepository.findOne({ slug })
    if (existed) {
      return existed
    }

    return await this.topicRepository.create({ ...data, slug })
  }

  public async update(id: string, data: UpdateTopicBodyType) {
    const topic = await this.topicRepository.updateById(id, data)
    if (!topic) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Topic not found')
    }
    return topic
  }

  public async getList(query: TopicsQueryType) {
    const { data, meta } = await this.topicRepository.list(TOPIC_LIST, query)
    return { data: this.topicMapper.toResponseList(data), meta }
  }
}
