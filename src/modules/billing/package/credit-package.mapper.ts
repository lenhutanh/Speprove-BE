import { singleton } from 'tsyringe'
import { Entity } from '~/core/persistence/entity.util'
import type { CreditPackageType } from './credit-package.model'
import { AdminCreditPackageResponseDto, PublicCreditPackageResponseDto } from './credit-package.dto'

@singleton()
export class CreditPackageMapper {
  toPublic(entity: Entity<CreditPackageType>): PublicCreditPackageResponseDto {
    return {
      id: entity.id,
      amount: entity.amount,
      bonusPercent: entity.bonusPercent,
      points: entity.points
    }
  }

  toPublicList(entities: Entity<CreditPackageType>[]): PublicCreditPackageResponseDto[] {
    return entities.map((entity) => this.toPublic(entity))
  }

  toAdmin(entity: Entity<CreditPackageType>): AdminCreditPackageResponseDto {
    return {
      ...this.toPublic(entity),
      status: entity.status,
      updatedAt: entity.updatedAt
    }
  }
}
