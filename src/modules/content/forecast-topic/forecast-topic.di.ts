import { container } from 'tsyringe'
import { ForecastTopicRepository } from './forecast-topic.repository'
import { FORECAST_TOPIC_TOKENS } from '~/modules/content/forecast-topic/forecast-topic.constants'

export const registerForecastTopicModule = () => {
  container.registerSingleton(FORECAST_TOPIC_TOKENS.IForecastTopicRepository, ForecastTopicRepository)
}
