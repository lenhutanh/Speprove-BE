import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import { GroupResponseDto } from './group.dto'
import type { GroupType } from './group.model'

@singleton()
export class GroupMapper extends BaseMapper<Entity<GroupType>, GroupResponseDto> {
  toResponse(entity: Entity<GroupType>): GroupResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      description: entity.description || '',
      kind: entity.kind,
      permissions: entity.permissionIds.map((p: any) => {
        return p && typeof p === 'object' && 'pCode' in p ? p.pCode : p.toString()
      })
    }
  }
}
