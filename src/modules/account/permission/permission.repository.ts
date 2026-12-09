import { QueryFilter } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { Permission, PermissionType } from './permission.model'
import { IPermissionRepository } from './permission.repository.interface'

export class PermissionRepository extends BaseRepository<PermissionType> implements IPermissionRepository {
  constructor() {
    super(Permission)
  }

  public async findDuplicate(
    fields: { name?: string; code?: string },
    excludeId?: string
  ): Promise<Entity<PermissionType> | null> {
    const orFilters: QueryFilter<PermissionType>[] = [
      ...(fields.name ? [{ name: fields.name }] : []),
      ...(fields.code ? [{ code: fields.code }] : [])
    ]

    if (orFilters.length === 0) return null

    const filter: QueryFilter<PermissionType> = excludeId
      ? { _id: { $ne: excludeId }, $or: orFilters }
      : { $or: orFilters }

    return await this.findOne(filter)
  }

  public async countExistingIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0
    return await this.count({ _id: { $in: ids } })
  }
}
