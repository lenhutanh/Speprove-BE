import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { asPopulated, Entity } from '~/core/persistence/entity.util'
import { SYSTEM_GROUP_NAMES } from './group.constants'
import { GroupResponseDto, GroupWithMemberCountDto } from './group.dto'
import type { GroupType } from './group.model'

type PopulatedPermission = { id: string; code: string }

@singleton()
export class GroupMapper extends BaseMapper<Entity<GroupType>, GroupResponseDto> {
  toResponse(entity: Entity<GroupType>): GroupResponseDto {
    const permissions = entity.permissionIds.map((p: unknown) => {
      const populated = asPopulated<PopulatedPermission>(p)
      return { id: populated?.id ?? String(p), code: populated?.code ?? String(p) }
    })

    return {
      id: entity.id,
      name: entity.name,
      description: entity.description || '',
      isSystem: SYSTEM_GROUP_NAMES.includes(entity.name),
      permissionIds: permissions.map((permission) => permission.id),
      permissions: permissions.map((permission) => permission.code)
    }
  }

  toWithMemberCount(entity: Entity<GroupType>, memberCount: number): GroupWithMemberCountDto {
    return { ...this.toResponse(entity), memberCount }
  }
}
