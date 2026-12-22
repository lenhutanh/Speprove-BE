import { container } from 'tsyringe'
import { ForecastRepository } from './forecast.repository'
import { FORECAST_TOKENS } from '~/modules/content/forecast/forecast.constants'

export const registerForecastModule = () => {
  container.registerSingleton(FORECAST_TOKENS.IForecastRepository, ForecastRepository)
}
