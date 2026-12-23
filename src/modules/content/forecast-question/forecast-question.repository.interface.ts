import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ForecastQuestionType } from './forecast-question.model'
import { ForecastQuestionQueryType, OfferedQuestionRow } from './forecast-question.type'

export interface IForecastQuestionRepository extends IBaseRepository<ForecastQuestionType> {
  orderStats(
    forecastId: string,
    part: number,
    scope: { forecastTopicId?: string; parentIds?: string[] }
  ): Promise<Map<string, { count: number; lastOrder: number }>>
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
