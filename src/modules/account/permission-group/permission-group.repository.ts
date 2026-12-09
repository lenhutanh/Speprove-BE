import { QueryFilter } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { PermissionGroup, PermissionGroupType } from './permission-group.model'
import { IPermissionGroupRepository } from './permission-group.repository.interface'

export class PermissionGroupRepository
  extends BaseRepository<PermissionGroupType>
  implements IPermissionGroupRepository
{
  constructor() {
    super(PermissionGroup)
  }

  public async findByName(name: string, excludeId?: string): Promise<Entity<PermissionGroupType> | null> {
    const filter: QueryFilter<PermissionGroupType> = excludeId ? { name, _id: { $ne: excludeId } } : { name }
    return await this.findOne(filter)
  }
}
