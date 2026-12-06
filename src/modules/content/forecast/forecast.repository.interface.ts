import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { ForecastType } from './forecast.model'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface IForecastRepository extends IBaseRepository<ForecastType> {}
