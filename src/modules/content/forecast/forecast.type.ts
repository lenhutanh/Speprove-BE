import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import {
  createForecastSchema,
  FORECAST_LIST,
  updateForecastSchema
} from '~/modules/content/forecast/forecast.validation'

export type CreateForecastBodyType = z.infer<typeof createForecastSchema>['body']
export type UpdateForecastBodyType = z.infer<typeof updateForecastSchema>['body']
export type ForecastQueryType = ListQuery<typeof FORECAST_LIST>
