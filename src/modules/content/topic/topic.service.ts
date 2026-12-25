import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { generateSlug } from '~/modules/content/slugify.util'
import { difficultyFilter, readDifficulty } from '../content-difficulty.util'
import { CONTENT_STATUS_MESSAGES } from '../content-status.constants'
import { assertCanChangeStatus } from '../content-status.util'
import type { ThemeRefDto } from '../theme/theme.dto'
import { ThemeService } from '../theme/theme.service'
import { themeFilter } from '../theme/theme.util'
import { TOPIC_MESSAGES, TOPIC_STATUS, TOPIC_TOKENS, TopicStatus } from './topic.constants'
import { ImportTopicsReportDto, TopicUnitDto, TopicListItemDto, TopicResponseDto } from './topic.dto'
import { TopicMapper } from './topic.mapper'
import type { TopicType } from './topic.model'
import { ITopicRepository } from './topic.repository.interface'
import { CreateTopicBodyType, ImportTopicsBodyType, TopicsQueryType, UpdateTopicBodyType } from './topic.type'
import { TOPIC_LIST } from './topic.validation'

@singleton()
export class TopicService {
  constructor(
    @inject(TOPIC_TOKENS.ITopicRepository) private readonly topicRepository: ITopicRepository,
    private readonly topicMapper: TopicMapper,
    private readonly themeService: ThemeService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async createNew(data: CreateTopicBodyType): Promise<TopicResponseDto> {
    const slug = generateSlug(data.name)
    await this.assertSlugFree(slug)
    if (data.themeId) await this.themeService.assertExists(data.themeId)

    try {
      const topic = await this.topicRepository.create({ ...data, slug, status: TOPIC_STATUS.DRAFT })
      return await this.toResponse(topic)
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, TOPIC_MESSAGES.TAKEN)
      throw error
    }
  }

  public async findOrCreate(data: CreateTopicBodyType): Promise<Entity<TopicType>> {
    const slug = generateSlug(data.name)

    const existed = await this.topicRepository.findOne({ slug })
    if (existed) return existed

    return await this.topicRepository.create({ ...data, slug })
  }

  public async findOrCreateMany(items: CreateTopicBodyType[]): Promise<Entity<TopicType>[]> {
    const { topics } = await this.resolveMany(items)
    if (topics.some((topic) => topic.status === TOPIC_STATUS.DRAFT)) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, TOPIC_MESSAGES.DRAFT_IN_IMPORT)
    }
    return topics
  }

  public async importNames(userId: string, data: ImportTopicsBodyType): Promise<ImportTopicsReportDto> {
    const themeIds = await this.themeService.resolveSlugs([data.theme])
    const themeId = data.theme && themeIds.get(data.theme)
    const items = data.names.map((name) => ({ name, difficulty: data.difficulty, themeId }))
    const { created } = await this.transactionRunner.run(() => this.resolveMany(items, TOPIC_STATUS.DRAFT))
    const report = { created, reused: data.names.length - created }
    logger.info(`Topic import by ${userId}: ${report.created} created, ${report.reused} reused`)
    return report
  }

  private async resolveMany(
    items: CreateTopicBodyType[],
    status?: TopicStatus
  ): Promise<{ topics: Entity<TopicType>[]; created: number }> {
    if (items.length === 0) return { topics: [], created: 0 }
    const itemBySlug = new Map<string, CreateTopicBodyType>()
    for (const item of items) {
      const slug = generateSlug(item.name)
      if (!itemBySlug.has(slug)) itemBySlug.set(slug, item)
    }

    const existing = await this.topicRepository.findBySlugs([...itemBySlug.keys()])
    const topicBySlug = new Map(existing.map((topic) => [topic.slug, topic]))

    const missing = [...itemBySlug.keys()].filter((slug) => !topicBySlug.has(slug))
    if (missing.length > 0) {
      await this.topicRepository.bulkWrite(
        missing.map((slug) => ({
          insertOne: { document: { ...itemBySlug.get(slug), slug, ...(status && { status }) } }
        }))
      )
      const created = await this.topicRepository.findBySlugs(missing)
      for (const topic of created) topicBySlug.set(topic.slug, topic)
    }

    return {
      topics: items.map((item) => topicBySlug.get(generateSlug(item.name)) as Entity<TopicType>),
      created: missing.length
    }
  }

  public async update(id: string, data: UpdateTopicBodyType): Promise<TopicResponseDto> {
    const slug = generateSlug(data.name)
    await this.assertSlugFree(slug, id)
    if (data.themeId) await this.themeService.assertExists(data.themeId)

    let topic: Entity<TopicType> | null
    try {
      topic = await this.topicRepository.updateById(id, { ...data, slug })
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, TOPIC_MESSAGES.TAKEN)
      throw error
    }
    if (!topic) throw new AppError(ERROR_CODES.NOT_FOUND, TOPIC_MESSAGES.NOT_FOUND)
    return await this.toResponse(topic)
  }

  public async setStatus(id: string, status: TopicStatus): Promise<TopicResponseDto> {
    const current = await this.findExisting(id)
    assertCanChangeStatus(current.status, status)
    if (current.status === status) return await this.toResponse(current)
    const topic = await this.topicRepository.updateOne({ _id: id, status: current.status }, { status })
    if (!topic) throw new AppError(ERROR_CODES.CONFLICT, CONTENT_STATUS_MESSAGES.NOT_ALLOWED)
    return await this.toResponse(topic)
  }

  public async deleteDraft(id: string): Promise<void> {
    const deleted = await this.topicRepository.hardDeleteMany({ _id: id, status: TOPIC_STATUS.DRAFT })
    if (deleted > 0) return
    await this.findExisting(id)
    throw new AppError(ERROR_CODES.CONFLICT, CONTENT_STATUS_MESSAGES.NOT_DRAFT)
  }

  public async getById(id: string): Promise<TopicResponseDto> {
    return await this.toResponse(await this.findExisting(id))
  }

  public async getList({ difficulty, themeId, ...query }: TopicsQueryType): Promise<Page<TopicListItemDto>> {
    const where = {
      ...(difficulty && { difficulty: difficultyFilter(difficulty) }),
      ...(themeId && { themeId: themeFilter(themeId) })
    }
    const { data, meta } = await this.topicRepository.list(TOPIC_LIST, query, where)
    const [counts, themes] = await Promise.all([
      this.topicRepository.countActiveQuestions(data.map((topic) => topic.id)),
      this.findThemes(data)
    ])
    return {
      data: data.map((topic) => ({
        ...this.topicMapper.toResponse(topic, themes),
        questionCount: counts.get(topic.id) ?? 0
      })),
      meta
    }
  }

  public async assertAllLinkable(ids: string[]): Promise<void> {
    const found = await this.topicRepository.findMany({ _id: { $in: ids } }, { limit: ids.length, select: 'status' })
    if (found.length !== ids.length) throw new AppError(ERROR_CODES.NOT_FOUND, TOPIC_MESSAGES.NOT_FOUND)
    if (found.some((topic) => topic.status === TOPIC_STATUS.DRAFT)) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, TOPIC_MESSAGES.IS_DRAFT)
    }
  }

  public async isDraft(id: string): Promise<boolean> {
    return (await this.topicRepository.count({ _id: id, status: TOPIC_STATUS.DRAFT })) > 0
  }

  public async getNames(ids: string[]): Promise<Map<string, string>> {
    return await this.readNames(ids)
  }

  public async getActiveNames(ids: string[]): Promise<Map<string, string>> {
    return await this.readNames(ids, { status: TOPIC_STATUS.ACTIVE })
  }

  public async getActiveUnits(ids: string[]): Promise<TopicUnitDto[]> {
    if (ids.length === 0) return []
    const topics = await this.topicRepository.findMany(
      { _id: { $in: ids }, status: TOPIC_STATUS.ACTIVE },
      { limit: ids.length, select: 'name difficulty themeId' }
    )
    return topics.map(({ id, name, difficulty, themeId }) => ({
      id,
      name,
      difficulty: readDifficulty(difficulty),
      themeId: themeId ? String(themeId) : null
    }))
  }

  public async exists(id: string): Promise<boolean> {
    return (await this.topicRepository.count({ _id: id })) > 0
  }

  private async toResponse(topic: Entity<TopicType>): Promise<TopicResponseDto> {
    return this.topicMapper.toResponse(topic, await this.findThemes([topic]))
  }

  private async findThemes(topics: Entity<TopicType>[]): Promise<Map<string, ThemeRefDto>> {
    return await this.themeService.getRefs(topics.flatMap(({ themeId }) => (themeId ? [String(themeId)] : [])))
  }

  private async readNames(ids: string[], where: { status?: TopicStatus } = {}): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map()
    const topics = await this.topicRepository.findMany(
      { ...where, _id: { $in: ids } },
      { limit: ids.length, select: 'name' }
    )
    return new Map(topics.map((topic) => [topic.id, topic.name]))
  }

  private async findExisting(id: string): Promise<Entity<TopicType>> {
    const topic = await this.topicRepository.findById(id)
    if (!topic) throw new AppError(ERROR_CODES.NOT_FOUND, TOPIC_MESSAGES.NOT_FOUND)
    return topic
  }

  private async assertSlugFree(slug: string, ownId?: string): Promise<void> {
    const holder = await this.topicRepository.findOne({ slug })
    if (holder && holder.id !== ownId) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, TOPIC_MESSAGES.TAKEN)
  }
}
