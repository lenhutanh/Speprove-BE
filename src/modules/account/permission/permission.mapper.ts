import { singleton } from 'tsyringe'
import { isRoutePermission } from '~/core/security/route-permission.registry'
import { Entity } from '~/core/persistence/entity.util'
import { PermissionResponseDto } from './permission.dto'
import type { PermissionType } from './permission.model'

@singleton()
export class PermissionMapper {
  toResponseList(
    entities: readonly Entity<PermissionType>[],
    groupNames: ReadonlyMap<string, string>,
    groupCounts: ReadonlyMap<string, number>
  ): PermissionResponseDto[] {
    return entities.map((entity) =>
      this.toResponse(entity, groupNames.get(String(entity.permissionGroupId)) ?? '', groupCounts.get(entity.id) ?? 0)
    )
  }

  toResponse(entity: Entity<PermissionType>, groupName: string, groupCount: number): PermissionResponseDto {
    return {
      id: entity.id,
      code: entity.code,
      name: entity.name,
      description: entity.description || '',
      inUse: isRoutePermission(entity.code),
      groupCount,
      group: { id: String(entity.permissionGroupId), name: groupName }
    }
  }
}
