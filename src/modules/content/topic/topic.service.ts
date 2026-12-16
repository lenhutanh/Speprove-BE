import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { generateSlug } from '~/core/utils/slugify.util'
import { TOPIC_MESSAGES, TOPIC_TOKENS, TopicStatus } from './topic.constants'
import { TopicResponseDto } from './topic.dto'
import { TopicMapper } from './topic.mapper'
import type { TopicType } from './topic.model'
import { ITopicRepository } from './topic.repository.interface'
import { CreateTopicBodyType, TopicsQueryType, UpdateTopicBodyType } from './topic.type'
import { TOPIC_LIST } from './topic.validation'

@singleton()
export class TopicService {
  constructor(
    @inject(TOPIC_TOKENS.ITopicRepository) private readonly topicRepository: ITopicRepository,
    private readonly topicMapper: TopicMapper
  ) {}

  public async createNew(data: CreateTopicBodyType): Promise<TopicResponseDto> {
    const slug = generateSlug(data.name)
    await this.assertSlugFree(slug)

    try {
      const topic = await this.topicRepository.create({ name: data.name, slug })
      return this.topicMapper.toResponse(topic)
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, TOPIC_MESSAGES.TAKEN)
      throw error
    }
  }

  public async findOrCreate(data: CreateTopicBodyType): Promise<Entity<TopicType>> {
    const slug = generateSlug(data.name)

    const existed = await this.topicRepository.findOne({ slug })
    if (existed) return existed

    return await this.topicRepository.create({ name: data.name, slug })
  }

  public async update(id: string, data: UpdateTopicBodyType): Promise<TopicResponseDto> {
    const slug = generateSlug(data.name)
    await this.assertSlugFree(slug, id)

    let topic: Entity<TopicType> | null
    try {
      topic = await this.topicRepository.updateById(id, { name: data.name, slug })
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, TOPIC_MESSAGES.TAKEN)
      throw error
    }
    if (!topic) throw new AppError(ERROR_CODES.NOT_FOUND, TOPIC_MESSAGES.NOT_FOUND)
    return this.topicMapper.toResponse(topic)
  }

  public async setStatus(id: string, status: TopicStatus): Promise<TopicResponseDto> {
    const topic = await this.topicRepository.updateById(id, { status })
    if (!topic) throw new AppError(ERROR_CODES.NOT_FOUND, TOPIC_MESSAGES.NOT_FOUND)
    return this.topicMapper.toResponse(topic)
  }

  public async getList(query: TopicsQueryType): Promise<Page<TopicResponseDto>> {
    const { data, meta } = await this.topicRepository.list(TOPIC_LIST, query)
    return { data: this.topicMapper.toResponseList(data), meta }
  }

  public async exists(id: string): Promise<boolean> {
    return (await this.topicRepository.count({ _id: id })) > 0
  }

  private async assertSlugFree(slug: string, ownId?: string): Promise<void> {
    const holder = await this.topicRepository.findOne({ slug })
    if (holder && holder.id !== ownId) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, TOPIC_MESSAGES.TAKEN)
  }
}
