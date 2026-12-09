import { ListQuery } from '~/core/persistence/list'
import { FORECAST_TOPIC_LIST } from './forecast-topic.validation'

export type ForecastTopicQueryType = ListQuery<typeof FORECAST_TOPIC_LIST>
