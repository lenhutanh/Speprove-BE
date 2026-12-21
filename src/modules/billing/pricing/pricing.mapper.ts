import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { PricingRuleType } from './pricing.model'
import { PricingRuleResponseDto } from './pricing.dto'
import type { PricingType } from './pricing.constants'

@singleton()
export class PricingMapper extends BaseMapper<Entity<PricingRuleType>, PricingRuleResponseDto> {
  toResponse(entity: Entity<PricingRuleType>): PricingRuleResponseDto {
    return {
      id: entity.id,
      type: entity.type as PricingType,
      part: entity.part ?? null,
      points: entity.points
    }
  }
}
