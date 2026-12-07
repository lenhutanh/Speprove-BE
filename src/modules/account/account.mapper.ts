import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import type { AccountType } from './account.model'
import type { GroupType } from './group/group.model'
import { AccountResponseDto } from './account.dto'
import { singleton } from 'tsyringe'
import { GroupMapper } from './group/group.mapper'

@singleton()
export class AccountMapper extends BaseMapper<Entity<AccountType>, AccountResponseDto> {
  constructor(private readonly groupMapper: GroupMapper) {
    super()
  }

  toResponse(entity: Entity<AccountType>): AccountResponseDto {
    const avatar = asPopulated<{ url: string }>(entity.avatarId)
    const group = asPopulated<Entity<GroupType>>(entity.groupId)

    return {
      id: entity.id,
      username: entity.username,
      email: entity.email,
      fullName: entity.fullName || '',
      avatarUrl: avatar?.url ?? '',
      kind: entity.kind,
      status: entity.status,
      group: group ? this.groupMapper.toResponse(group) : null,
      isSuperAdmin: !!entity.isSuperAdmin,
      createdAt: entity.createdAt?.toISOString() || '',
      selectedVoiceId: entity?.selectedVoiceId ? entity?.selectedVoiceId : undefined,
      balance: entity.balance,
      hasPassword: Boolean(entity.password)
    }
  }
}
