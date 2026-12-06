import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity, isEntity } from '~/core/persistence/entity.util'
import type { ForecastType } from './forecast.model'
import { ForecastResponseDto } from './forecast.dto'
import type { ImageFileType } from '../../file/file.model'

@singleton()
export class ForecastMapper extends BaseMapper<Entity<ForecastType>, ForecastResponseDto> {
  toResponse(entity: Entity<ForecastType>): ForecastResponseDto {
    const { validFrom, validTo } = getQuarterRange(entity.quarter, entity.year)

    return {
      id: entity.id,
      name: entity.name,
      slug: entity.slug,
      quarter: entity.quarter,
      year: entity.year,
      thumbnail: isEntity(entity.thumbnailId) ? (entity.thumbnailId as unknown as Entity<ImageFileType>).url : null,
      description: entity.description || null,
      validFrom: validFrom.toISOString(),
      validTo: validTo.toISOString(),
      createdAt: entity.createdAt?.toISOString() || ''
    }
  }
}

function getQuarterRange(quarter: number, year: number) {
  const startMonth = (quarter - 1) * 4
  const validFrom = new Date(year, startMonth, 1)
  const validTo = new Date(year, startMonth + 4, 0)
  return { validFrom, validTo }
}
