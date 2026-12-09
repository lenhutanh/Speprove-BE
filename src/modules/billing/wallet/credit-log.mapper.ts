import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { CreditLogType } from './credit-log.model'
import { CreditLogResponseDto } from './credit-log.dto'

@singleton()
export class CreditLogMapper extends BaseMapper<Entity<CreditLogType>, CreditLogResponseDto> {
  public toResponse(entity: Entity<CreditLogType>): CreditLogResponseDto {
    return {
      id: entity.id,
      type: entity.type,
      amount: entity.amount,
      description: entity.description,
      descriptionKey: entity.descriptionKey ?? undefined,
      descriptionMetadata: entity.descriptionMetadata ?? undefined,
      refType: entity.refType ?? undefined,
      refId: entity.refId ?? undefined,
      balanceBefore: entity.balanceBefore,
      balanceAfter: entity.balanceAfter,
      createdAt: entity.createdAt
    }
  }
}
