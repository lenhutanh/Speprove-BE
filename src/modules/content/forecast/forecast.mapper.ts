import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { ForecastType } from './forecast.model'
import { MONTHS_PER_QUARTER } from './forecast.constants'
import { ForecastResponseDto } from './forecast.dto'

@singleton()
export class ForecastMapper extends BaseMapper<Entity<ForecastType>, ForecastResponseDto> {
  toResponse(entity: Entity<ForecastType>, thumbnail: string | null = null): ForecastResponseDto {
    const { validFrom, validTo } = getQuarterRange(entity.quarter, entity.year)

    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      quarter: entity.quarter,
      year: entity.year,
      status: entity.status,
      thumbnail,
      description: entity.description || null,
      validFrom: validFrom.toISOString(),
      validTo: validTo.toISOString(),
      createdAt: entity.createdAt?.toISOString() || ''
    }
  }
}

function getQuarterRange(quarter: number, year: number) {
  const startMonth = (quarter - 1) * MONTHS_PER_QUARTER
  const validFrom = new Date(year, startMonth, 1)
  const validTo = new Date(year, startMonth + MONTHS_PER_QUARTER, 0)
  return { validFrom, validTo }
}
