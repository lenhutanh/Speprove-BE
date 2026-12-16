import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import {
  createForecastSchema,
  FORECAST_ADMIN_LIST,
  FORECAST_LIST,
  importForecastSchema,
  setForecastStatusSchema,
  updateForecastSchema
} from '~/modules/content/forecast/forecast.validation'

export type CreateForecastBodyType = z.infer<typeof createForecastSchema>['body']
export type UpdateForecastBodyType = z.infer<typeof updateForecastSchema>['body']
export type ImportForecastBodyType = z.infer<typeof importForecastSchema>['body']
export type SetForecastStatusBodyType = z.infer<typeof setForecastStatusSchema>['body']
export type ForecastQueryType = ListQuery<typeof FORECAST_LIST>
export type ForecastAdminQueryType = ListQuery<typeof FORECAST_ADMIN_LIST>
