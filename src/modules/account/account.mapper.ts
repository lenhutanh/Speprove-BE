import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import type { AccountType } from './account.model'
import type { GroupType } from './group/group.model'
import { AccountResponseDto, IntroductionDto, StudyGoalDto } from './account.dto'
import { singleton } from 'tsyringe'
import { buildPublicFileUrl } from '~/modules/file/public'
import { GroupMapper } from './group/group.mapper'

const toIsoDate = (date?: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null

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
      examDate: toIsoDate(entity.examDate),
      onboardedAt: entity.onboardedAt?.toISOString() ?? null,
      ...this.toIntroduction(entity)
    }
  }

  toIntroduction({ bio, occupation, interests }: Entity<AccountType>): IntroductionDto {
    return { bio: bio || null, occupation: occupation ?? null, interests: interests ?? [] }
  }

  toStudyGoal({ targetBand, examDate, balance }: Entity<AccountType>): StudyGoalDto {
    return { targetBand: targetBand ?? null, examDate: toIsoDate(examDate), balance }
  }
}
