import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { TopicService } from '../topic/topic.service'
import { VoiceService } from '../voice/voice.service'
import { PART_KIND, QUESTION_MESSAGES, QUESTION_STATUS, QUESTION_TOKENS, QuestionStatus } from './question.constants'
import { QuestionResponseDto, QuestionSummaryDto } from './question.dto'
import { QuestionMapper } from './question.mapper'
import type { Part2QuestionType, Part3QuestionType, QuestionType } from './question.model'
import { IQuestionRepository } from './question.repository.interface'
import {
  CreateQuestionBodyType,
  QuestionContentScope,
  QuestionsQueryType,
  UpdateQuestionBodyType
} from './question.type'
import {
  cleanQuestionContent,
  isOfferedQuestion,
  normalizeQuestionContent,
  questionScope,
  QuestionWithContext
} from './question.util'

@singleton()
export class QuestionService {
  constructor(
    @inject(QUESTION_TOKENS.IQuestionRepository) private readonly questionRepository: IQuestionRepository,
    private readonly questionMapper: QuestionMapper,
    private readonly topicService: TopicService,
    private readonly voiceService: VoiceService
  ) {}

  public async createNew(data: CreateQuestionBodyType): Promise<QuestionResponseDto> {
    const content = cleanQuestionContent(data.content)
    await this.assertReferences(data)
    await this.assertContentFree(questionScope(data), content)

    try {
      const question = await this.insert({ ...data, content })
      return this.questionMapper.toResponse(question)
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, QUESTION_MESSAGES.TAKEN)
      throw error
    }
  }

  public async findOrCreate(data: CreateQuestionBodyType): Promise<Entity<QuestionType>> {
    const content = cleanQuestionContent(data.content)
    const existed = await this.questionRepository.findOne({
      ...questionScope(data),
      normalizedContent: normalizeQuestionContent(content)
    })
    return existed ?? (await this.insert({ ...data, content }))
  }

  public async findOrCreateMany(items: CreateQuestionBodyType[]): Promise<Entity<QuestionType>[]> {
    if (items.length === 0) return []
    const entries = items.map((item) => this.toBankEntry(item))
    const unique = [...new Map(entries.map((entry) => [entry.key, entry])).values()]

    const found = new Map<string, Entity<QuestionType>>()
    const collect = (questions: Entity<QuestionType>[]) => {
      for (const question of questions) found.set(this.toBankEntry(question as CreateQuestionBodyType).key, question)
    }
    collect(await this.questionRepository.findInScopes(this.groupByScope(unique)))

    const missing = unique.filter((entry) => !found.has(entry.key))
    if (missing.length > 0) {
      await this.questionRepository.bulkWrite(
        missing.map(({ item, normalizedContent }) => ({ insertOne: { document: { ...item, normalizedContent } } }))
      )
      collect(await this.questionRepository.findInScopes(this.groupByScope(missing)))
    }

    return entries.map((entry) => found.get(entry.key) as Entity<QuestionType>)
  }

  public async update(id: string, data: UpdateQuestionBodyType): Promise<QuestionResponseDto> {
    const question = (await this.findExisting(id)) as Entity<Part3QuestionType>
    const changesCard = data.category !== undefined || data.bulletPoints !== undefined
    if (changesCard && question.part !== PART_KIND.TWO) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.PART2_ONLY)
    }

    const content = data.content === undefined ? undefined : cleanQuestionContent(data.content)
    if (content !== undefined && content !== question.content) {
      const scope = { part: question.part, topicId: question.topicId, parentId: question.parentId }
      await this.assertContentFree(scope, content, question.id)
    }

    // The part in the filter makes Mongoose cast with the discriminator, which owns category and bulletPoints
    let updated: Entity<QuestionType> | null
    try {
      updated = await this.questionRepository.updateOne(
        { _id: id, part: question.part },
        {
          ...data,
          ...(content !== undefined && { content, normalizedContent: normalizeQuestionContent(content) })
        }
      )
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, QUESTION_MESSAGES.TAKEN)
      throw error
    }
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.NOT_FOUND)
    return this.questionMapper.toResponse(updated)
  }

  public async setStatus(id: string, status: QuestionStatus): Promise<QuestionResponseDto> {
    const question = await this.questionRepository.updateById(id, { status })
    if (!question) throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.NOT_FOUND)
    return this.questionMapper.toResponse(question)
  }

  public async getList(query: QuestionsQueryType): Promise<Page<QuestionResponseDto>> {
    const { data, meta } = await this.questionRepository.listByQuery(query)
    return { data: this.questionMapper.toResponseList(data), meta }
  }

  public async getSummary(id: string): Promise<QuestionSummaryDto> {
    const question = (await this.questionRepository.findById(id, {
      populate: [
        { path: 'topicId', select: 'name status' },
        { path: 'parentId', select: 'content status' }
      ]
    })) as QuestionWithContext | null
    if (!question || !isOfferedQuestion(question)) {
      throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.NOT_FOUND)
    }

    return {
      id: question.id,
      content: question.content,
      part: question.part,
      category: question.category ?? null,
      bulletPoints: question.bulletPoints ?? [],
      topicName: question.topicId?.name ?? null,
      parentContent: question.parentId?.content ?? null
    }
  }

  public async getQuestionAudio(questionId: string, voiceId: string): Promise<{ audioUrl: string }> {
    const question = await this.findExisting(questionId)
    const audio = await this.voiceService.getAudio(voiceId, question.content)
    return { audioUrl: audio.audioUrl }
  }

  public async countExisting(ids: string[]): Promise<number> {
    return await this.questionRepository.count({ _id: { $in: ids } })
  }

  private async findExisting(id: string): Promise<Entity<QuestionType>> {
    const question = await this.questionRepository.findById(id)
    if (!question) throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.NOT_FOUND)
    return question
  }

  private toBankEntry(question: CreateQuestionBodyType) {
    const item = { ...question, content: cleanQuestionContent(question.content) }
    const scope = { topicId: undefined, parentId: undefined, ...questionScope(item) }
    const normalizedContent = normalizeQuestionContent(item.content)
    const scopeKey = `${scope.part}|${scope.topicId ?? ''}|${scope.parentId ?? ''}`
    return { item, scope, scopeKey, normalizedContent, key: `${scopeKey}|${normalizedContent}` }
  }

  private groupByScope(entries: ReturnType<QuestionService['toBankEntry']>[]): QuestionContentScope[] {
    const scopes = new Map<string, QuestionContentScope>()
    for (const { scope, scopeKey, normalizedContent } of entries) {
      const group = scopes.get(scopeKey) ?? { ...scope, normalizedContents: [] }
      group.normalizedContents.push(normalizedContent)
      scopes.set(scopeKey, group)
    }
    return [...scopes.values()]
  }

  private async insert(data: CreateQuestionBodyType): Promise<Entity<QuestionType>> {
    const fields = { ...data, normalizedContent: normalizeQuestionContent(data.content) }
    switch (fields.part) {
      case PART_KIND.ONE:
        return await this.questionRepository.createPart1Question(fields)
      case PART_KIND.TWO:
        return await this.questionRepository.createPart2Question(fields)
      case PART_KIND.THREE:
        return await this.questionRepository.createPart3Question(fields)
    }
  }

  private async assertReferences(data: CreateQuestionBodyType): Promise<void> {
    if (data.part === PART_KIND.ONE && !(await this.topicService.exists(data.topicId))) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.TOPIC_MISSING)
    }
    if (data.part !== PART_KIND.THREE) return

    const isCueCard = await this.questionRepository.count({ _id: data.parentId, part: PART_KIND.TWO })
    if (!isCueCard) throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.CUE_CARD_MISSING)
  }

  private async assertContentFree(scope: object, content: string, ownId?: string): Promise<void> {
    const holder = await this.questionRepository.findOne({
      ...scope,
      normalizedContent: normalizeQuestionContent(content)
    })
    if (holder && holder.id !== ownId) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, QUESTION_MESSAGES.TAKEN)
    }
  }
}
