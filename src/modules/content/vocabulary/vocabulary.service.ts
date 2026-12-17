import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { QuestionService } from '../question/question.service'
import { VoiceService } from '../voice/voice.service'
import { IQuestionVocabularyRepository } from './question-vocabulary.repository.interface'
import {
  VOCABULARY_MESSAGES,
  VOCABULARY_STATUS,
  VOCABULARY_TOKENS,
  VocabularyStatus,
  VocabularyType
} from './vocabulary.constants'
import { PublicVocabularyDto, VocabularyResponseDto } from './vocabulary.dto'
import { VocabularyMapper } from './vocabulary.mapper'
import type { VocabularyDocumentType } from './vocabulary.model'
import { IVocabularyRepository } from './vocabulary.repository.interface'
import {
  CreateVocabularyBodyType,
  QuestionVocabularyQueryType,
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
    const { questionIds, ...changes } = data
    const ids = questionIds && (await this.existingQuestionIds(questionIds))

    const text = changes.text === undefined ? word.text : cleanVocabularyText(changes.text)
    const normalizedText = normalizeVocabularyText(text)
    await this.assertWordFree(normalizedText, changes.type ?? word.type, word.id)

    try {
      const updated = await this.transactionRunner.run(async () => {
        const entity = await this.vocabularyRepository.updateById(id, { ...changes, text, normalizedText })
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

  public async getAudio(id: string, voiceId: string): Promise<{ audioUrl: string }> {
    const word = await this.vocabularyRepository.findOne({ _id: id, status: VOCABULARY_STATUS.ACTIVE })
    if (!word) throw new AppError(ERROR_CODES.NOT_FOUND, VOCABULARY_MESSAGES.NOT_FOUND)

    const audio = await this.voiceService.getAudio(voiceId, word.text)
    return { audioUrl: audio.audioUrl }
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
