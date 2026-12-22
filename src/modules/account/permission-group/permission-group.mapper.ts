import { singleton } from 'tsyringe'
import { Entity } from '~/core/persistence/entity.util'
import { PermissionResponseDto } from '../permission/permission.dto'
import { PermissionGroupResponseDto } from './permission-group.dto'
import type { PermissionGroupType } from './permission-group.model'

@singleton()
export class PermissionGroupMapper {
  toResponse(
    entity: Entity<PermissionGroupType>,
    permissions: readonly PermissionResponseDto[]
  ): PermissionGroupResponseDto {
    return {
      id: entity.id,
      name: entity.name,
      permissions: permissions
        .filter((permission) => permission.group.id === entity.id)
        .map(({ group: _group, ...item }) => item)
    }
  }
}
