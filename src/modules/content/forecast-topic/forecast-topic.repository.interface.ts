import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ForecastTopicType } from './forecast-topic.model'
import { ForecastTopicQueryType } from './forecast-topic.type'

export interface IForecastTopicRepository extends IBaseRepository<ForecastTopicType> {
  getList(query: ForecastTopicQueryType): Promise<any>
  getRandom(forecastId: string, excludeIds: string[], limit: number): Promise<any>
}
