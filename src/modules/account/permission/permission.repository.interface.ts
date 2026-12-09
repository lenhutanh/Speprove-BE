import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { PermissionType } from './permission.model'

export interface IPermissionRepository extends IBaseRepository<PermissionType> {
  findDuplicate(fields: { name?: string; code?: string }, excludeId?: string): Promise<Entity<PermissionType> | null>
  countExistingIds(ids: string[]): Promise<number>
}
