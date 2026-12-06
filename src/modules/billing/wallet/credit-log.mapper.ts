import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { CreditLogType } from './credit-log.model'
import { CreditLogResponseDto } from './credit-log.dto'

@singleton()
export class CreditLogMapper extends BaseMapper<Entity<CreditLogType>, CreditLogResponseDto> {
  public toResponse(domain: any): CreditLogResponseDto {
    return {
      id: domain.id,
      type: domain.type as 'plus' | 'minus',
      amount: domain.amount,
      description: domain.description,
      descriptionKey: domain.descriptionKey,
      descriptionMetadata: domain.descriptionMetadata
        ? domain.descriptionMetadata instanceof Map
          ? Object.fromEntries(domain.descriptionMetadata)
          : domain.descriptionMetadata
        : undefined,
      refType: domain.refType,
      refId: domain.refId?.toString(),
      balanceBefore: domain.balanceBefore,
      balanceAfter: domain.balanceAfter,
      createdAt: domain.createdAt
    }
  }

  public toResponseList(domains: Entity<CreditLogType>[]): CreditLogResponseDto[] {
    return domains.map((domain) => this.toResponse(domain))
  }
}
