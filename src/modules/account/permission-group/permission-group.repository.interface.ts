import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { PermissionGroupType } from './permission-group.model'

export interface IPermissionGroupRepository extends IBaseRepository<PermissionGroupType> {
  findByName(name: string, excludeId?: string): Promise<Entity<PermissionGroupType> | null>
}
