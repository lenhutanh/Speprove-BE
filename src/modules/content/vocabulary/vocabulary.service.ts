import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { logger } from '~/core/logging/logger'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import type { QuestionResponseDto } from '../question/question.dto'
import { QuestionService } from '../question/question.service'
import { VoiceService } from '../voice/voice.service'
import { IQuestionVocabularyRepository } from './question-vocabulary.repository.interface'
import {
  VOCABULARY_LEVEL_BY_CEFR,
  VOCABULARY_LIMITS,
  VOCABULARY_MESSAGES,
  VOCABULARY_STATUS,
  VOCABULARY_TOKENS,
  VocabularyStatus,
  VocabularyType
} from './vocabulary.constants'
import {
  ImportVocabularyReportDto,
  LinkVocabularyReportDto,
  PublicVocabularyDto,
  VocabularyCountDto,
  VocabularyResponseDto
} from './vocabulary.dto'
import { VocabularyMapper } from './vocabulary.mapper'
import type { VocabularyDocumentType } from './vocabulary.model'
import { IVocabularyRepository } from './vocabulary.repository.interface'
import {
  CreateVocabularyBodyType,
  ImportVocabularyBodyType,
  LinkVocabularyBodyType,
  QuestionVocabularyQueryType,
  VocabularyQuestionsQueryType,
  UpdateVocabularyBodyType,
  VocabularyQueryType
} from './vocabulary.type'
import { cleanVocabularyText, normalizeVocabularyText } from './vocabulary.util'
import { QUESTION_VOCABULARY_LIST, VOCABULARY_LIST } from './vocabulary.validation'

@singleton()
export class VocabularyService {
  constructor(
    @inject(VOCABULARY_TOKENS.IVocabularyRepository)
    private readonly vocabularyRepository: IVocabularyRepository,
    @inject(VOCABULARY_TOKENS.IQuestionVocabularyRepository)
    private readonly linkRepository: IQuestionVocabularyRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly vocabularyMapper: VocabularyMapper,
    private readonly questionService: QuestionService,
    private readonly voiceService: VoiceService
  ) {}

  public async createNew(data: CreateVocabularyBodyType): Promise<VocabularyResponseDto> {
    const { questionIds, ...word } = data
    const ids = await this.existingQuestionIds(questionIds)
    const normalizedText = normalizeVocabularyText(word.text)
    await this.assertWordFree(normalizedText, word.type)

    try {
      const created = await this.transactionRunner.run(async () => {
        const entity = await this.vocabularyRepository.create({
          ...word,
          level: VOCABULARY_LEVEL_BY_CEFR[word.cefr],
          text: cleanVocabularyText(word.text),
          normalizedText
        })
        await this.linkRepository.replace(entity.id, ids)
        return entity
      })
      return this.vocabularyMapper.toResponse(created, ids)
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, VOCABULARY_MESSAGES.TAKEN)
      throw error
    }
  }

  public async getAll({ questionId, ...query }: VocabularyQueryType): Promise<Page<VocabularyResponseDto>> {
    const where = questionId ? { _id: { $in: await this.linkRepository.findVocabularyIds(questionId) } } : {}
    const { data, meta } = await this.vocabularyRepository.list(VOCABULARY_LIST, query, where)
    const links = await this.linkRepository.findQuestionIds(data.map((word) => word.id))
    return { data: data.map((word) => this.vocabularyMapper.toResponse(word, links.get(word.id) ?? [])), meta }
  }

  public async getList({ questionId, ...query }: QuestionVocabularyQueryType): Promise<Page<PublicVocabularyDto>> {
    const ids = await this.linkRepository.findVocabularyIds(questionId)
    const { data, meta } = await this.vocabularyRepository.list(QUESTION_VOCABULARY_LIST, query, {
      _id: { $in: ids },
      status: VOCABULARY_STATUS.ACTIVE
    })
    return { data: data.map((word) => this.vocabularyMapper.toPublicResponse(word, questionId)), meta }
  }

  public async update(id: string, data: UpdateVocabularyBodyType): Promise<VocabularyResponseDto> {
    const word = await this.findExisting(id)
    const { questionIds, ipaUs, ipaUk, ...changes } = data
    const sounds = Object.entries({ ipaUs, ipaUk })
    const written = sounds.filter(([, value]) => value)
    const cleared = sounds.filter(([, value]) => value === '')
    const ids = questionIds && (await this.existingQuestionIds(questionIds))

    const text = changes.text === undefined ? word.text : cleanVocabularyText(changes.text)
    const normalizedText = normalizeVocabularyText(text)
    await this.assertWordFree(normalizedText, changes.type ?? word.type, word.id)

    try {
      const updated = await this.transactionRunner.run(async () => {
        const entity = await this.vocabularyRepository.updateById(id, {
          ...changes,
          ...(changes.cefr && { level: VOCABULARY_LEVEL_BY_CEFR[changes.cefr] }),
          ...Object.fromEntries(written),
          ...(cleared.length && { $unset: Object.fromEntries(cleared.map(([field]) => [field, 1])) }),
          text,
          normalizedText
        })
        if (!entity) throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.NOT_FOUND)
        if (ids) await this.linkRepository.replace(id, ids)
        return entity
      })
      return this.withQuestions(updated)
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, VOCABULARY_MESSAGES.TAKEN)
      throw error
    }
  }

  public async setStatus(id: string, status: VocabularyStatus): Promise<VocabularyResponseDto> {
    const word = await this.vocabularyRepository.updateById(id, { status })
    if (!word) throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.NOT_FOUND)
    return this.withQuestions(word)
  }

  public async remove(id: string): Promise<void> {
    await this.findExisting(id)
    await this.transactionRunner.run(async () => {
      await this.linkRepository.replace(id, [])
      await this.vocabularyRepository.hardDeleteMany({ _id: id })
    })
  }

  public async getById(id: string): Promise<VocabularyResponseDto> {
    return this.withQuestions(await this.findExisting(id))
  }

  public async getCounts(questionIds: string[]): Promise<VocabularyCountDto[]> {
    const counts = await this.linkRepository.countByQuestionIds(questionIds)
    return questionIds.map((questionId) => ({ questionId, count: counts.get(questionId) ?? 0 }))
  }

  public async countActiveWords(questionIds: string[]): Promise<Map<string, number>> {
    return await this.linkRepository.countActiveByQuestionIds(questionIds)
  }

  public async getQuestions(id: string, query: VocabularyQuestionsQueryType): Promise<Page<QuestionResponseDto>> {
    await this.findExisting(id)
    const links = await this.linkRepository.findQuestionIds([id])
    return this.questionService.listByIds(links.get(id) ?? [], query)
  }

  public async link({ vocabularyIds, questionIds }: LinkVocabularyBodyType): Promise<LinkVocabularyReportDto> {
    const words = [...new Set(vocabularyIds)]
    const questions = [...new Set(questionIds)]
    if ((await this.vocabularyRepository.count({ _id: { $in: words } })) !== words.length) {
      throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.NOT_FOUND)
    }
    await this.assertLinkable(questions)
    const pairs = words.flatMap((vocabularyId) => questions.map((questionId) => ({ vocabularyId, questionId })))

    const linked = await this.addLinks(words, questions, pairs)
    return { linked, skipped: pairs.length - linked }
  }

  public async unlink(vocabularyId: string, questionId: string): Promise<void> {
    if (!(await this.linkRepository.removeLink({ vocabularyId, questionId }))) {
      throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.LINK_MISSING)
    }
  }

  public async importWords(userId: string, data: ImportVocabularyBodyType): Promise<ImportVocabularyReportDto> {
    const { questionId, words } = data
    if (questionId) await this.assertLinkable([questionId])
    const entries = words.map((word) => ({
      ...word,
      text: cleanVocabularyText(word.text),
      normalizedText: normalizeVocabularyText(word.text),
      level: VOCABULARY_LEVEL_BY_CEFR[word.cefr]
    }))
    const keyOf = (word: { normalizedText: string; type: string }) => `${word.type}:${word.normalizedText}`

    try {
      const report = await this.transactionRunner.run(async () => {
        const found = await this.vocabularyRepository.findByKeys(entries)
        const taken = new Set(found.map(keyOf))
        const missing = entries.filter((entry) => !taken.has(keyOf(entry)))
        if (missing.length) {
          await this.vocabularyRepository.bulkWrite(
            missing.map((document) => ({ insertOne: { document: document as never } }))
          )
        }
        if (!questionId) return { created: missing.length, linked: 0, skipped: found.length }
        const all = missing.length ? await this.vocabularyRepository.findByKeys(entries) : found
        const ids = all.map((word) => word.id)
        const pairs = ids.map((vocabularyId) => ({ vocabularyId, questionId }))
        const linked = await this.addLinks(ids, [questionId], pairs)
        return { created: missing.length, linked, skipped: pairs.length - linked }
      })
      logger.info(
        `Vocabulary import by ${userId} into ${questionId ? `question ${questionId}` : 'the bank'}: ` +
          `${report.created} created, ${report.linked} linked, ${report.skipped} skipped`
      )
      return report
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, VOCABULARY_MESSAGES.TAKEN)
      throw error
    }
  }

  public async getAudio(id: string, voiceId: string): Promise<{ audioUrl: string }> {
    const word = await this.vocabularyRepository.findOne({ _id: id, status: VOCABULARY_STATUS.ACTIVE })
    if (!word) throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.NOT_FOUND)

    const audio = await this.voiceService.getAudio(voiceId, word.text)
    return { audioUrl: audio.audioUrl }
  }

  private async assertLinkable(questionIds: string[]): Promise<void> {
    if ((await this.questionService.countLinkable(questionIds)) !== questionIds.length) {
      throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.QUESTION_MISSING)
    }
  }

  private async addLinks(
    vocabularyIds: string[],
    questionIds: string[],
    pairs: { vocabularyId: string; questionId: string }[]
  ): Promise<number> {
    return this.transactionRunner.run(async () => {
      const current = await this.linkRepository.findQuestionIds(vocabularyIds)
      const overflows = vocabularyIds.some(
        (id) => new Set([...(current.get(id) ?? []), ...questionIds]).size > VOCABULARY_LIMITS.QUESTIONS_MAX
      )
      if (overflows) {
        throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, VOCABULARY_MESSAGES.TOO_MANY_QUESTIONS)
      }
      return this.linkRepository.addLinks(pairs)
    })
  }

  private async withQuestions(word: Entity<VocabularyDocumentType>): Promise<VocabularyResponseDto> {
    const links = await this.linkRepository.findQuestionIds([word.id])
    return this.vocabularyMapper.toResponse(word, links.get(word.id) ?? [])
  }

  private async findExisting(id: string): Promise<Entity<VocabularyDocumentType>> {
    const word = await this.vocabularyRepository.findById(id)
    if (!word) throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.NOT_FOUND)
    return word
  }

  private async existingQuestionIds(questionIds: string[]): Promise<string[]> {
    const ids = [...new Set(questionIds)]
    if (ids.length && (await this.questionService.countLinkable(ids)) !== ids.length) {
      throw new AppError(ERROR_CODES.BUSINESS_RULE_VIOLATION, VOCABULARY_MESSAGES.QUESTION_MISSING)
    }
    return ids
  }

  private async assertWordFree(normalizedText: string, type: VocabularyType, ownId?: string): Promise<void> {
    const holder = await this.vocabularyRepository.findOne({ normalizedText, type })
    if (holder && holder.id !== ownId) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, VOCABULARY_MESSAGES.TAKEN)
  }
}
