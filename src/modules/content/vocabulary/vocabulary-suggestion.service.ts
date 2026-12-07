import { inject, singleton } from 'tsyringe'
import {
  VocabularySuggestionStatus,
  VOCABULARY_SUGGESTION_SOURCE,
  VOCABULARY_SUGGESTION_STATUS
} from './vocabulary-suggestion.constants'
import { TOKENS } from '~/core/di/di.constants'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IVocabularySuggestionRepository } from './vocabulary-suggestion.repository.interface'
import {
  ApprovedVocabularySuggestionQuery,
  CreateVocabularySuggestionData,
  UpdateVocabularySuggestionData,
  VocabularySuggestionQuery
} from './vocabulary-suggestion.type'
import { VOCABULARY_SUGGESTION_LIST } from './vocabulary-suggestion.validation'
import { VocabularySuggestionMapper } from './vocabulary-suggestion.mapper'
import { GeneratedAudioService } from '../../tts/generated-audio.service'

@singleton()
export class VocabularySuggestionService {
  constructor(
    @inject(TOKENS.IVocabularySuggestionRepository)
    private readonly vocabularySuggestionRepository: IVocabularySuggestionRepository,
    private readonly vocabularySuggestionMapper: VocabularySuggestionMapper,
    private readonly generatedAudioService: GeneratedAudioService
  ) {}

  public async createManual(data: CreateVocabularySuggestionData) {
    const normalizedText = this.normalizeText(data.text)
    const existed = await this.vocabularySuggestionRepository.findOne({
      questionId: data.questionId,
      normalizedText
    })

    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Vocabulary suggestion already exists for this question')
    }

    const result = await this.vocabularySuggestionRepository.create({
      questionId: data.questionId,
      normalizedText,
      text: this.cleanText(data.text),
      type: data.type,
      meaningVi: data.meaningVi.trim(),
      example: data.example.trim(),
      level: data.level,
      status: data.status ?? VOCABULARY_SUGGESTION_STATUS.APPROVED,
      source: VOCABULARY_SUGGESTION_SOURCE.ADMIN,
      occurrenceCount: 0
    })

    return this.vocabularySuggestionMapper.toResponse(result)
  }

  public async getList(query: VocabularySuggestionQuery) {
    const { data, meta } = await this.vocabularySuggestionRepository.list(
      VOCABULARY_SUGGESTION_LIST,
      query,
      {},
      {
        path: 'questionId',
        select: 'content part'
      }
    )
    return { data: this.vocabularySuggestionMapper.toResponseList(data), meta }
  }

  public async getApprovedByQuestion({ questionId, level, limit }: ApprovedVocabularySuggestionQuery) {
    const filter = { questionId, status: VOCABULARY_SUGGESTION_STATUS.APPROVED, ...(level && { level }) }
    const result = await this.vocabularySuggestionRepository.findMany(filter, {
      limit,
      sort: {
        occurrenceCount: -1,
        lastOccurredAt: -1,
        createdAt: -1
      }
    })
    return this.vocabularySuggestionMapper.toPublicResponseList(result)
  }

  public async upsertExtractedSuggestion(data: CreateVocabularySuggestionData) {
    const normalizedText = this.normalizeText(data.text)

    return await this.vocabularySuggestionRepository.updateOne(
      {
        questionId: data.questionId,
        normalizedText
      },
      {
        $set: {
          lastOccurredAt: new Date()
        },
        $setOnInsert: {
          questionId: data.questionId,
          normalizedText,
          text: this.cleanText(data.text),
          type: data.type,
          meaningVi: data.meaningVi.trim(),
          example: data.example.trim(),
          level: data.level,
          status: VOCABULARY_SUGGESTION_STATUS.PENDING,
          source: VOCABULARY_SUGGESTION_SOURCE.LLM
        },
        $inc: {
          occurrenceCount: 1
        }
      },
      { upsert: true }
    )
  }

  public async update(id: string, data: UpdateVocabularySuggestionData) {
    const updateData: Record<string, unknown> = { ...data }

    if (data.text) {
      updateData.text = this.cleanText(data.text)
      updateData.normalizedText = this.normalizeText(data.text)
    }

    if (data.meaningVi) updateData.meaningVi = data.meaningVi.trim()
    if (data.example) updateData.example = data.example.trim()

    const updated = await this.vocabularySuggestionRepository.updateById(id, updateData)
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Vocabulary suggestion not found')

    return updated
  }

  public async approve(id: string) {
    return await this.changeStatus(id, VOCABULARY_SUGGESTION_STATUS.APPROVED)
  }

  public async hide(id: string) {
    return await this.changeStatus(id, VOCABULARY_SUGGESTION_STATUS.HIDDEN)
  }

  public normalizeText(text: string) {
    return this.cleanText(text)
      .toLowerCase()
      .replace(/[\u201c\u201d]/g, '"')
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/\s+/g, ' ')
  }

  private async changeStatus(id: string, status: VocabularySuggestionStatus) {
    const updated = await this.vocabularySuggestionRepository.updateById(id, { status })
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Vocabulary suggestion not found')

    return updated
  }

  private cleanText(text: string) {
    return text.trim().replace(/\s+/g, ' ')
  }

  public async getVocabularyAudio(id: string, voiceId: string) {
    const vocab = await this.vocabularySuggestionRepository.findOne({
      _id: id,
      status: VOCABULARY_SUGGESTION_STATUS.APPROVED
    })

    if (!vocab) throw new AppError(ERROR_CODES.NOT_FOUND, 'Vocabulary suggestion not found')

    const audio = await this.generatedAudioService.getOrCreate({ text: vocab.text, voiceId })

    return { audioUrl: audio.audioUrl }
  }
}
