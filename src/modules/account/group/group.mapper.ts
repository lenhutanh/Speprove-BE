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
      permissions: entity.permissionIds.map((p: unknown) => {
        if (p && typeof p === 'object' && 'code' in p) {
          return String((p as { code: string }).code)
        }
        return String(p)
      })
    }
  }
}
