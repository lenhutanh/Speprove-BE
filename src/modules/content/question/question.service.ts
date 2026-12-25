import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES, ErrorCode } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { logger } from '~/core/logging/logger'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { FORECAST_QUESTION_TOKENS } from '../forecast-question/forecast-question.constants'
import { IForecastQuestionRepository } from '../forecast-question/forecast-question.repository.interface'
import { ThemeService } from '../theme/theme.service'
import { TopicService } from '../topic/topic.service'
import { VoiceService } from '../voice/voice.service'
import { CONTENT_STATUS_MESSAGES } from '../content-status.constants'
import { assertCanChangeStatus } from '../content-status.util'
import { PART_KIND, QUESTION_MESSAGES, QUESTION_STATUS, QUESTION_TOKENS, QuestionStatus } from './question.constants'
import {
  ActivateDraftsReportDto,
  ImportQuestionsReportDto,
  QuestionResponseDto,
  QuestionSummaryDto
} from './question.dto'
import { QuestionMapper } from './question.mapper'
import type { Part2QuestionType, Part3QuestionType, QuestionType } from './question.model'
import { IQuestionRepository } from './question.repository.interface'
import {
  ActivateDraftsBodyType,
  CreateQuestionBodyType,
  ImportQuestionsBodyType,
  ImportTargetBodyType,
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
    private readonly themeService: ThemeService,
    private readonly voiceService: VoiceService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    @inject(FORECAST_QUESTION_TOKENS.IForecastQuestionRepository)
    private readonly forecastQuestionRepository: IForecastQuestionRepository
  ) {}

  public async createNew(data: CreateQuestionBodyType): Promise<QuestionResponseDto> {
    const content = cleanQuestionContent(data.content)
    await this.assertReferences(data)
    await this.assertContentFree(questionScope(data), content)

    try {
      const question = await this.insert({ ...data, content }, QUESTION_STATUS.DRAFT)
      return await this.toResponse(question)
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
    const { questions } = await this.resolveMany(items)
    if (questions.some((question) => question.status === QUESTION_STATUS.DRAFT)) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.DRAFT_IN_IMPORT)
    }
    return questions
  }

  public async importContents(userId: string, data: ImportQuestionsBodyType): Promise<ImportQuestionsReportDto> {
    if (data.part !== PART_KIND.TWO) await this.assertImportTarget(data)
    const items = await this.toImportItems(data)

    const { created } = await this.transactionRunner.run(() => this.resolveMany(items, QUESTION_STATUS.DRAFT))
    const report = { created, reused: items.length - created }
    logger.info(
      `Question import by ${userId} into ${this.importTargetName(data)}: ` +
        `${report.created} created, ${report.reused} reused`
    )
    return report
  }

  private async resolveMany(
    items: CreateQuestionBodyType[],
    status?: QuestionStatus
  ): Promise<{ questions: Entity<QuestionType>[]; created: number }> {
    if (items.length === 0) return { questions: [], created: 0 }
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
        missing.map(({ item, normalizedContent }) => ({
          insertOne: { document: { ...item, normalizedContent, ...(status && { status }) } }
        }))
      )
      collect(await this.questionRepository.findInScopes(this.groupByScope(missing)))
    }

    return {
      questions: entries.map((entry) => found.get(entry.key) as Entity<QuestionType>),
      created: missing.length
    }
  }

  public async update(id: string, data: UpdateQuestionBodyType): Promise<QuestionResponseDto> {
    const question = (await this.findExisting(id)) as Entity<Part3QuestionType>
    const changesCard = [data.category, data.difficulty, data.themeId, data.bulletPoints].some(
      (field) => field !== undefined
    )
    if (changesCard && question.part !== PART_KIND.TWO) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.PART2_ONLY)
    }
    if (data.themeId) await this.themeService.assertExists(data.themeId)
    const isMoved = await this.checkMove(question, data)

    const content = data.content === undefined ? undefined : cleanQuestionContent(data.content)
    if (isMoved || (content !== undefined && content !== question.content)) {
      const { topicId = question.topicId, parentId = question.parentId } = data
      await this.assertContentFree({ part: question.part, topicId, parentId }, content ?? question.content, question.id)
    }

    // The part in the filter makes Mongoose cast with the discriminator, which owns the fields of a cue card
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
    return await this.toResponse(updated)
  }

  public async setStatus(id: string, status: QuestionStatus): Promise<QuestionResponseDto> {
    const current = await this.findExisting(id)
    assertCanChangeStatus(current.status, status)
    if (current.status === status) return await this.toResponse(current)
    const question = await this.questionRepository.updateOne({ _id: id, status: current.status }, { status })
    if (!question) throw new AppError(ERROR_CODES.CONFLICT, CONTENT_STATUS_MESSAGES.NOT_ALLOWED)
    return await this.toResponse(question)
  }

  public async activateDrafts(data: ActivateDraftsBodyType): Promise<ActivateDraftsReportDto> {
    const parent = data.part === PART_KIND.ONE ? { topicId: data.topicId } : { parentId: data.parentId }
    const { modified } = await this.questionRepository.updateMany(
      { part: data.part, ...parent, status: QUESTION_STATUS.DRAFT },
      { status: QUESTION_STATUS.ACTIVE }
    )
    return { activated: modified }
  }

  public async deleteDraft(id: string): Promise<void> {
    const question = await this.findExisting(id)
    if (question.status !== QUESTION_STATUS.DRAFT) {
      throw new AppError(ERROR_CODES.CONFLICT, CONTENT_STATUS_MESSAGES.NOT_DRAFT)
    }
    if (
      question.part === PART_KIND.TWO &&
      (await this.questionRepository.count({ part: PART_KIND.THREE, parentId: id })) > 0
    ) {
      throw new AppError(ERROR_CODES.CONFLICT, QUESTION_MESSAGES.HAS_CHILDREN)
    }
    const deleted = await this.questionRepository.hardDeleteMany({ _id: id, status: QUESTION_STATUS.DRAFT })
    if (deleted === 0) throw new AppError(ERROR_CODES.CONFLICT, CONTENT_STATUS_MESSAGES.NOT_DRAFT)
  }

  public async getById(id: string): Promise<QuestionResponseDto> {
    const question = await this.findExisting(id)
    const [detailed] = await this.withContext(await this.toResponses([question]))
    return detailed
  }

  public async getList(query: QuestionsQueryType): Promise<Page<QuestionResponseDto>> {
    const { data, meta } = await this.questionRepository.listByQuery(query)
    return { data: await this.withContext(await this.toResponses(data)), meta }
  }

  public async listByIds(ids: string[], query: QuestionsQueryType): Promise<Page<QuestionResponseDto>> {
    const { data, meta } = await this.questionRepository.listByQuery(query, ids)
    return { data: await this.withContext(await this.toResponses(data)), meta }
  }

  public async getSummary(id: string): Promise<QuestionSummaryDto> {
    const [summary] = await this.getSummaries([id])
    return summary
  }

  public async getSummaries(ids: string[]): Promise<QuestionSummaryDto[]> {
    const offered = await this.findOffered(ids)
    return ids.map((id) => {
      const question = offered.get(id)
      if (!question) throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.NOT_FOUND)
      return {
        id: question.id,
        content: question.content,
        part: question.part,
        category: question.category ?? null,
        bulletPoints: question.bulletPoints ?? [],
        topicId: question.topicId?.id ?? null,
        topicName: question.topicId?.name ?? null,
        parentId: question.parentId?.id ?? null,
        parentContent: question.parentId?.content ?? null
      }
    })
  }

  /** The given questions that a learner can no longer open. */
  public async findHiddenIds(ids: string[]): Promise<string[]> {
    const offered = await this.findOffered(ids)
    return ids.filter((id) => !offered.has(id))
  }

  private async findOffered(ids: string[]): Promise<Map<string, QuestionWithContext>> {
    if (ids.length === 0) return new Map()
    const found = (await this.questionRepository.findMany(
      { _id: { $in: ids } },
      {
        limit: ids.length,
        populate: [
          { path: 'topicId', select: 'name status' },
          { path: 'parentId', select: 'content status' }
        ]
      }
    )) as unknown as QuestionWithContext[]
    return new Map(found.filter(isOfferedQuestion).map((question) => [question.id, question]))
  }

  public async getQuestionAudio(questionId: string, voiceId: string): Promise<{ audioUrl: string }> {
    const question = await this.findExisting(questionId)
    if (question.status === QUESTION_STATUS.DRAFT)
      throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.NOT_FOUND)
    const audio = await this.voiceService.getAudio(voiceId, question.content)
    return { audioUrl: audio.audioUrl }
  }

  public async countLinkable(ids: string[]): Promise<number> {
    return await this.questionRepository.count({ _id: { $in: ids }, status: { $ne: QUESTION_STATUS.DRAFT } })
  }

  public async getCueCardContents(ids: string[]): Promise<Map<string, string>> {
    return await this.readCueCards(ids)
  }

  public async getActiveCueCardContents(ids: string[]): Promise<Map<string, string>> {
    return await this.readCueCards(ids, { status: QUESTION_STATUS.ACTIVE })
  }

  private async toResponse(question: Entity<QuestionType>): Promise<QuestionResponseDto> {
    const [response] = await this.toResponses([question])
    return response
  }

  private async toResponses(questions: Entity<QuestionType>[]): Promise<QuestionResponseDto[]> {
    const themes = await this.themeService.getRefs(
      questions.flatMap((question) => {
        const { themeId } = question as Entity<Part2QuestionType>
        return themeId ? [String(themeId)] : []
      })
    )
    return questions.map((question) => this.questionMapper.toResponse(question, themes))
  }

  private async withContext(questions: QuestionResponseDto[]): Promise<QuestionResponseDto[]> {
    const distinct = (ids: (string | undefined)[]) => [...new Set(ids.filter((id): id is string => Boolean(id)))]

    const [topicNames, parentContents] = await Promise.all([
      this.topicService.getNames(distinct(questions.map((question) => question.topicId))),
      this.getCueCardContents(distinct(questions.map((question) => question.parentId)))
    ])

    return questions.map((question) => ({
      ...question,
      topicName: question.topicId ? topicNames.get(question.topicId) : undefined,
      parentContent: question.parentId ? parentContents.get(question.parentId) : undefined
    }))
  }

  private async readCueCards(ids: string[], where: { status?: QuestionStatus } = {}): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map()
    const cueCards = await this.questionRepository.findMany(
      { ...where, _id: { $in: ids }, part: PART_KIND.TWO },
      { limit: ids.length, select: 'content' }
    )
    return new Map(cueCards.map((cueCard) => [cueCard.id, cueCard.content]))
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

  private async insert(data: CreateQuestionBodyType, status?: QuestionStatus): Promise<Entity<QuestionType>> {
    const fields = { ...data, normalizedContent: normalizeQuestionContent(data.content), ...(status && { status }) }
    switch (fields.part) {
      case PART_KIND.ONE:
        return await this.questionRepository.createPart1Question(fields)
      case PART_KIND.TWO:
        return await this.questionRepository.createPart2Question(fields)
      case PART_KIND.THREE:
        return await this.questionRepository.createPart3Question(fields)
    }
  }

  private async toImportItems(data: ImportQuestionsBodyType): Promise<CreateQuestionBodyType[]> {
    switch (data.part) {
      case PART_KIND.ONE:
        return data.contents.map((content) => ({ part: PART_KIND.ONE, topicId: data.topicId, content }))
      case PART_KIND.TWO: {
        const themeIds = await this.themeService.resolveSlugs(data.cueCards.map(({ theme }) => theme))
        return data.cueCards.map(({ theme, ...cueCard }) => ({
          part: PART_KIND.TWO,
          ...cueCard,
          themeId: theme && themeIds.get(theme)
        }))
      }
      case PART_KIND.THREE:
        return data.contents.map((content) => ({ part: PART_KIND.THREE, parentId: data.parentId, content }))
    }
  }

  private importTargetName(data: ImportQuestionsBodyType): string {
    switch (data.part) {
      case PART_KIND.ONE:
        return data.topicId
      case PART_KIND.TWO:
        return 'the cue cards'
      case PART_KIND.THREE:
        return data.parentId
    }
  }

  private async assertImportTarget(data: ImportTargetBodyType): Promise<void> {
    if (data.part === PART_KIND.ONE) {
      if (!(await this.topicService.exists(data.topicId))) {
        throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.TOPIC_MISSING)
      }
      await this.assertTopicNotDraft(data.topicId, ERROR_CODES.VALIDATION_ERROR)
      return
    }
    const parent = await this.questionRepository.findById(data.parentId, { select: 'part' })
    if (!parent) throw new AppError(ERROR_CODES.NOT_FOUND, QUESTION_MESSAGES.CUE_CARD_MISSING)
    if (parent.part !== PART_KIND.TWO) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, QUESTION_MESSAGES.PARENT_NOT_CUE_CARD)
    }
  }

  private async assertTopicNotDraft(topicId: string, code: ErrorCode): Promise<void> {
    if (await this.topicService.isDraft(topicId)) throw new AppError(code, QUESTION_MESSAGES.TOPIC_IS_DRAFT)
  }

  private async assertReferences(data: CreateQuestionBodyType): Promise<void> {
    if (data.part === PART_KIND.ONE) {
      if (!(await this.topicService.exists(data.topicId))) {
        throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.TOPIC_MISSING)
      }
      await this.assertTopicNotDraft(data.topicId, ERROR_CODES.BUSINESS_RULE_VIOLATION)
    }
    if (data.part === PART_KIND.TWO && data.themeId) await this.themeService.assertExists(data.themeId)
    if (data.part !== PART_KIND.THREE) return

    const isCueCard = await this.questionRepository.count({ _id: data.parentId, part: PART_KIND.TWO })
    if (!isCueCard) throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.CUE_CARD_MISSING)
  }

  /** Returns whether the question goes to another topic or cue card. The links of a forecast would no longer fit it. */
  private async checkMove(question: Entity<Part3QuestionType>, data: UpdateQuestionBodyType): Promise<boolean> {
    const { id, part } = question
    if (data.topicId && part !== PART_KIND.ONE) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.PART1_ONLY)
    }
    if (data.parentId && part !== PART_KIND.THREE) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.PART3_ONLY)
    }
    const current = String(part === PART_KIND.ONE ? question.topicId : question.parentId)
    const target = data.topicId ?? data.parentId
    if (!target || target === current) return false

    await this.assertReferences({ ...data, part, content: question.content } as CreateQuestionBodyType)
    if ((await this.forecastQuestionRepository.count({ questionId: id })) > 0) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, QUESTION_MESSAGES.IN_FORECAST)
    }
    return true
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
