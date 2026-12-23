import { container } from 'tsyringe'
import { ForecastQuestionRepository } from './forecast-question.repository'
import { FORECAST_QUESTION_TOKENS } from '~/modules/content/forecast-question/forecast-question.constants'

export const registerForecastQuestionModule = () => {
  container.registerSingleton(FORECAST_QUESTION_TOKENS.IForecastQuestionRepository, ForecastQuestionRepository)
}
