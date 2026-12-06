import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity, isEntity } from '~/core/persistence/entity.util'
import type { AccountType } from './account.model'
import { AccountResponseDto } from './account.dto'
import { singleton } from 'tsyringe'
import { GroupMapper } from './group/group.mapper'

@singleton()
export class AccountMapper extends BaseMapper<Entity<AccountType>, AccountResponseDto> {
  constructor(private readonly groupMapper: GroupMapper) {
    super()
  }

  toResponse(entity: Entity<AccountType>): AccountResponseDto {
    const isAvatarPopulated = entity.avatarId && typeof entity.avatarId === 'object' && 'url' in entity.avatarId
    return {
      id: entity.id,
      username: entity.username,
      email: entity.email,
      fullName: entity.fullName || '',
      avatarUrl: isAvatarPopulated ? (entity.avatarId as any).url : '',
      kind: entity.kind,
      status: entity.status,
      group: isEntity(entity.groupId) ? this.groupMapper.toResponse(entity.groupId as any) : null,
      isSuperAdmin: !!entity.isSuperAdmin,
      createdAt: entity.createdAt?.toISOString() || '',
      selectedVoiceId: entity?.selectedVoiceId ? entity?.selectedVoiceId.toString() : undefined,
      balance: entity.balance,
      hasPassword: Boolean(entity.password)
    }
  }
}
