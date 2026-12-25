import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ForecastQuestionType } from './forecast-question.model'
import type { PartKind } from '../question/question.constants'
import {
  OfferedLinkRow,
  ForecastContentRow,
  ForecastQuestionQueryType,
  OfferedQuestionRow,
  OrderScopes
} from './forecast-question.type'

export interface IForecastQuestionRepository extends IBaseRepository<ForecastQuestionType> {
  findOfferedLinks(forecastIds: string[], questionIds: string[]): Promise<OfferedLinkRow[]>
  findLinkedQuestionIds(forecastId: string): Promise<Set<string>>
  orderStats(forecastId: string, part: PartKind, scopeIds?: string[]): Promise<OrderScopes>
  countContent(forecastIds: string[]): Promise<Map<string, ForecastContentRow>>
  findNeighbours(
    link: {
      forecastId: string
      part: number
      order: number
      forecastTopicId?: string
      parentId?: string
      category?: string
    },
    onlyActive: boolean
  ): Promise<{ prev: { id: string; content: string } | null; next: { id: string; content: string } | null }>
  getList(query: ForecastQuestionQueryType, onlyActive: boolean, hiddenTopicLinkIds: string[]): Promise<any>
  listOffered(forecastId: string): Promise<OfferedQuestionRow[]>
  getRandomPart1Questions(forecastTopicId: string, limit: number): Promise<any>
  getRandomPart2Question(forecastId: string, excludeQuestionIds: string[], minPart3Questions: number): Promise<any>
  getRandomPart3Questions(forecastId: string, parentId: string, limit: number): Promise<any>
}
