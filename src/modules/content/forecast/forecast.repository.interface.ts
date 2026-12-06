import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ForecastType } from './forecast.model'

export type IForecastRepository = IBaseRepository<ForecastType>
