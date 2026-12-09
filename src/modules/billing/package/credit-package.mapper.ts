import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { CreditPackageType } from './credit-package.model'
import { CreditPackageResponseDto } from './credit-package.dto'

@singleton()
export class CreditPackageMapper extends BaseMapper<Entity<CreditPackageType>, CreditPackageResponseDto> {
  toResponse(entity: Entity<CreditPackageType>): CreditPackageResponseDto {
    return {
      id: entity.id,
      amount: entity.amount,
      points: entity.points,
      isActive: entity.isActive
    }
  }
}
