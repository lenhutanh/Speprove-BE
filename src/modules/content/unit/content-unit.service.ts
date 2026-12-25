import { inject, singleton } from 'tsyringe'
import { readDifficulty } from '../content-difficulty.util'
import { FORECAST_LIMITS, FORECAST_STATUS } from '../forecast/forecast.constants'
import { ForecastService } from '../forecast/forecast.service'
import { FORECAST_QUESTION_TOKENS } from '../forecast-question/forecast-question.constants'
import { IForecastQuestionRepository } from '../forecast-question/forecast-question.repository.interface'
import { FORECAST_TOPIC_TOKENS } from '../forecast-topic/forecast-topic.constants'
import { IForecastTopicRepository } from '../forecast-topic/forecast-topic.repository.interface'
import { PART_KIND, PartKind } from '../question/question.constants'
import { QuestionService } from '../question/question.service'
import { ThemeService } from '../theme/theme.service'
import { TopicService } from '../topic/topic.service'
import { VocabularyService } from '../vocabulary/vocabulary.service'
import {
  CatalogDto,
  CatalogQuestionDto,
  CatalogUnitDto,
  ContentUnitNameDto,
  ForecastOptionDto,
  ForecastScopeDto,
  PracticeLinkDto
} from './content-unit.dto'

@singleton()
export class ContentUnitService {
  constructor(
    @inject(FORECAST_TOPIC_TOKENS.IForecastTopicRepository)
    private readonly forecastTopicRepository: IForecastTopicRepository,
    @inject(FORECAST_QUESTION_TOKENS.IForecastQuestionRepository)
    private readonly forecastQuestionRepository: IForecastQuestionRepository,
    private readonly forecastService: ForecastService,
    private readonly topicService: TopicService,
    private readonly themeService: ThemeService,
    private readonly questionService: QuestionService,
    private readonly vocabularyService: VocabularyService
  ) {}

  public async findNames(part: PartKind, ids: string[]): Promise<Map<string, string>> {
    return part === PART_KIND.ONE
      ? await this.topicService.getNames(ids)
      : await this.questionService.getCueCardContents(ids)
  }

  public async resolveForecastScope(forecastId?: string): Promise<ForecastScopeDto> {
    const rows = await this.forecastService.listAnalyzable()
    const forecasts: ForecastOptionDto[] = rows.map(({ id, quarter, year, status }) => ({ id, quarter, year, status }))
    const index = forecastId
      ? forecasts.findIndex((item) => item.id === forecastId)
      : forecasts.findIndex((item) => item.status === FORECAST_STATUS.PUBLISHED)

    const currentIndex = !forecastId && index === -1 ? (forecasts.length > 0 ? 0 : -1) : index
    if (currentIndex === -1) return { forecasts, current: null, previous: null }

    return {
      forecasts,
      current: forecasts[currentIndex],
      previous: forecasts[currentIndex + 1] ?? null
    }
  }

  public async listUnits(forecastId: string, part: PartKind): Promise<ContentUnitNameDto[]> {
    const ids = await this.findLinkedIds(part, forecastId)
    const names =
      part === PART_KIND.ONE
        ? await this.topicService.getActiveNames(ids)
        : await this.questionService.getActiveCueCardContents(ids)
    return [...names].map(([id, name]) => ({ id, name }))
  }

  public async getCatalog(): Promise<CatalogDto | null> {
    const forecast = await this.forecastService.findLatestPublished()
    if (!forecast) return null
    const [themes, units] = await Promise.all([this.themeService.listActive(), this.getOfferedUnits(forecast.id)])
    return { forecastId: forecast.id, forecastSlug: forecast.slug, themes, units }
  }

  public async getReadableUnits(forecastId: string): Promise<CatalogUnitDto[]> {
    await this.forecastService.assertReadable(forecastId, false)
    return await this.getOfferedUnits(forecastId)
  }

  private async getOfferedUnits(forecastId: string): Promise<CatalogUnitDto[]> {
    const rows = await this.forecastQuestionRepository.listOffered(forecastId)
    const [topics, wordCounts] = await Promise.all([
      this.topicService.getActiveUnits([...new Set(rows.flatMap((row) => row.topicId ?? []))]),
      this.vocabularyService.countActiveWords(rows.map((row) => row.questionId))
    ])

    const units = new Map<string, CatalogUnitDto>()
    for (const topic of topics) {
      units.set(topic.id, { ...topic, part: PART_KIND.ONE, questions: [] })
    }
    for (const row of rows.filter((item) => item.part === PART_KIND.TWO)) {
      const { questionId: id, content: name } = row
      units.set(id, {
        id,
        part: PART_KIND.TWO,
        name,
        difficulty: readDifficulty(row.difficulty),
        themeId: row.themeId ? String(row.themeId) : null,
        questions: []
      })
    }
    for (const { linkId, questionId, part, content, topicId, parentId } of rows) {
      const question: CatalogQuestionDto = {
        questionId,
        linkId,
        part,
        content,
        wordCount: wordCounts.get(questionId) ?? 0
      }
      units.get(topicId ?? parentId ?? questionId)?.questions.push(question)
    }
    return [...units.values()].filter((unit) => unit.questions.length > 0)
  }

  /** The practice page of each question, in the active forecast when it is there. Hidden questions are left out. */
  public async findPracticeLinks(questionIds: string[]): Promise<Map<string, PracticeLinkDto>> {
    if (questionIds.length === 0) return new Map()
    const forecasts = await this.forecastService.listAnalyzable()
    const isPublished = ({ status }: { status: string }) => status === FORECAST_STATUS.PUBLISHED
    const byPreference = [...forecasts.filter(isPublished), ...forecasts.filter((item) => !isPublished(item))]
    const rows = await this.forecastQuestionRepository.findOfferedLinks(
      byPreference.map((forecast) => forecast.id),
      questionIds
    )

    const links = new Map<string, PracticeLinkDto>()
    for (const { id, slug } of byPreference) {
      for (const { questionId, linkId } of rows.filter((row) => row.forecastId === id)) {
        if (!links.has(questionId)) links.set(questionId, { forecastSlug: slug, forecastQuestionId: linkId })
      }
    }
    return links
  }

  /** The given links that an administrator took out of their forecast. */
  public async findRemovedLinkIds(linkIds: string[]): Promise<string[]> {
    if (linkIds.length === 0) return []
    const links = await this.forecastQuestionRepository.findMany(
      { _id: { $in: linkIds } },
      { limit: linkIds.length, select: '_id' }
    )
    const existing = new Set(links.map((link) => link.id))
    return linkIds.filter((id) => !existing.has(id))
  }

  private async findLinkedIds(part: PartKind, forecastId: string): Promise<string[]> {
    switch (part) {
      case PART_KIND.ONE: {
        const links = await this.forecastTopicRepository.findMany({ forecastId }, { limit: FORECAST_LIMITS.TOPICS_MAX })
        return links.map((link) => String(link.topicId))
      }
      case PART_KIND.TWO: {
        const links = await this.forecastQuestionRepository.findMany(
          { forecastId, part },
          { limit: FORECAST_LIMITS.CUE_CARDS_MAX }
        )
        return links.map((link) => String(link.questionId))
      }
      case PART_KIND.THREE:
        return [...(await this.forecastQuestionRepository.orderStats(forecastId, part)).keys()]
    }
  }
}
