import { PART_KIND } from './question.constants'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IQuestionRepository } from './question.repository.interface'
import type { Part2QuestionType, Part3QuestionType, QuestionType } from './question.model'
import { CreateQuestionBodyType, QuestionsQueryType, UpdateQuestionBodyType } from './question.type'
import { QUESTION_LIST } from './question.validation'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { Entity } from '~/core/persistence/entity.util'
import { QuestionMapper } from './question.mapper'
import { QuestionSummaryDto } from './question.dto'
import { checkSpelling, getSuggestions } from './question-spelling.service'
import { GeneratedAudioService } from '../../tts/generated-audio.service'

type QuestionWithContext = Omit<Entity<Part2QuestionType & Part3QuestionType>, 'topicId' | 'parentId'> & {
  topicId?: { name: string } | null
  parentId?: { content: string } | null
}

@singleton()
export class QuestionService {
  constructor(
    @inject(TOKENS.IQuestionRepository) private readonly questionRepository: IQuestionRepository,
    private readonly questionMapper: QuestionMapper,
    private readonly generatedAudioService: GeneratedAudioService
  ) {}

  public async createNew(data: CreateQuestionBodyType) {
    const { errors } = checkSpelling(data.content)

    if (errors.length) {
      const suggestions = errors.map((w) => ({
        word: w,
        suggestion: getSuggestions(w)
      }))

      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `Spelling errors: ${JSON.stringify(suggestions)}`)
    }

    let question: Entity<QuestionType> | null = null

    switch (data.part) {
      case PART_KIND.ONE:
        question = await this.questionRepository.createPart1Question({
          ...data,
          topicId: data.topicId
        })
        break

      case PART_KIND.TWO:
        question = await this.questionRepository.createPart2Question(data)
        break

      case PART_KIND.THREE:
        question = await this.questionRepository.createPart3Question({
          ...data,
          parentId: data.parentId
        })
        break
    }

    return this.questionMapper.toResponse(question)
  }

  public async findOrCreate(data: CreateQuestionBodyType): Promise<Entity<QuestionType>> {
    let question: Entity<QuestionType> | null = null

    switch (data.part) {
      case PART_KIND.ONE:
        question = await this.questionRepository.findOne({
          content: data.content.trim(),
          part: PART_KIND.ONE,
          topicId: data.topicId
        })
        break

      case PART_KIND.TWO:
        question = await this.questionRepository.findOne({
          content: data.content.trim(),
          part: PART_KIND.TWO
        })
        break

      case PART_KIND.THREE:
        question = await this.questionRepository.findOne({
          content: data.content.trim(),
          part: PART_KIND.THREE,
          parentId: data.parentId
        })
        break
    }

    if (question) {
      return question
    }

    let createdQuestion: Entity<QuestionType> | null = null
    switch (data.part) {
      case PART_KIND.ONE:
        createdQuestion = await this.questionRepository.createPart1Question({
          ...data,
          topicId: data.topicId
        })
        break

      case PART_KIND.TWO:
        createdQuestion = await this.questionRepository.createPart2Question(data)
        break

      case PART_KIND.THREE:
        createdQuestion = await this.questionRepository.createPart3Question({
          ...data,
          parentId: data.parentId
        })
        break
    }

    if (!createdQuestion) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Failed to create question')
    }

    return createdQuestion
  }

  public async getSummary(id: string): Promise<QuestionSummaryDto> {
    const question = (await this.questionRepository.findById(id, {
      populate: [
        { path: 'topicId', select: 'name' },
        { path: 'parentId', select: 'content' }
      ]
    })) as QuestionWithContext | null
    if (!question) throw new AppError(ERROR_CODES.NOT_FOUND, 'Question not found')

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

  public async update(id: string, data: UpdateQuestionBodyType) {
    const question = await this.questionRepository.updateById(id, data)
    if (!question) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Question not found')
    }
    return question
  }

  public async getList(query: QuestionsQueryType) {
    const { data, meta } = await this.questionRepository.list(QUESTION_LIST, query)
    return { data: this.questionMapper.toResponseList(data), meta }
  }

  public async getQuestionAudio(questionId: string, voiceId: string) {
    const question = await this.questionRepository.findById(questionId)

    if (!question) throw new AppError(ERROR_CODES.NOT_FOUND, 'Question not found')

    const audio = await this.generatedAudioService.getOrCreate({ text: question.content, voiceId })

    return { audioUrl: audio.audioUrl }
  }
}
