import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import type { AccountType } from './account.model'
import type { GroupType } from './group/group.model'
import { AccountResponseDto } from './account.dto'
import { singleton } from 'tsyringe'
import { buildPublicFileUrl } from '~/modules/file/public'
import { GroupMapper } from './group/group.mapper'

@singleton()
export class AccountMapper extends BaseMapper<Entity<AccountType>, AccountResponseDto> {
  constructor(private readonly groupMapper: GroupMapper) {
    super()
  }

  toResponse(entity: Entity<AccountType>): AccountResponseDto {
    const avatar = asPopulated<{ storageKey: string }>(entity.avatarId)
    const group = asPopulated<Entity<GroupType>>(entity.groupId)

    return {
      id: entity.id,
      email: entity.email,
      fullName: entity.fullName,
      avatarUrl: avatar ? buildPublicFileUrl(avatar.storageKey) : '',
      status: entity.status,
      group: group ? this.groupMapper.toResponse(group) : null,
      isSuperAdmin: !!entity.isSuperAdmin,
      createdAt: entity.createdAt?.toISOString() || '',
      selectedVoiceId: entity.selectedVoiceId ? String(entity.selectedVoiceId) : undefined,
      balance: entity.balance,
      hasPassword: Boolean(entity.password),
      phone: entity.phone ?? null,
      targetBand: entity.targetBand ?? null,
      examDate: entity.examDate ? entity.examDate.toISOString().slice(0, 10) : null
    }
  }
}
