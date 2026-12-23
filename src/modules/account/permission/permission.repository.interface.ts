import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { PermissionType } from './permission.model'

export interface IPermissionRepository extends IBaseRepository<PermissionType> {
  findAllByCode(): Promise<Entity<PermissionType>[]>
  countExistingIds(ids: string[]): Promise<number>
  findCodesByIds(ids: string[]): Promise<string[]>
  findDuplicate(code: string, name: string, excludeId?: string): Promise<Entity<PermissionType> | null>
}
