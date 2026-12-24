import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ForecastTopicType } from './forecast-topic.model'
import { ForecastTopicQueryType } from './forecast-topic.type'

export interface IForecastTopicRepository extends IBaseRepository<ForecastTopicType> {
  getList(query: ForecastTopicQueryType, onlyActive: boolean): Promise<any>
  countByForecast(forecastIds: string[]): Promise<Map<string, number>>
  findInactiveLinkIds(forecastId: string): Promise<string[]>
  getRandom(forecastId: string, excludeTopicIds: string[], limit: number, minQuestions: number): Promise<any>
}
