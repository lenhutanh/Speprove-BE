import { Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity, toEntity } from '~/core/persistence/entity.util'
import { Permission, PermissionType } from './permission.model'
import { IPermissionRepository } from './permission.repository.interface'

export class PermissionRepository extends BaseRepository<PermissionType> implements IPermissionRepository {
  constructor() {
    super(Permission)
  }

  public async findAllByCode(): Promise<Entity<PermissionType>[]> {
    const permissions = await this.aggregate<PermissionType>([{ $sort: { code: 1 } }])
    return permissions.map((permission) => toEntity<PermissionType>(permission))
  }

  public async countExistingIds(ids: string[]): Promise<number> {
    if (ids.length === 0) return 0
    return await this.count({ _id: { $in: ids } })
  }

  public async findDuplicate(code: string, name: string, excludeId?: string): Promise<Entity<PermissionType> | null> {
    return await this.findOne({ $or: [{ code }, { name }], ...(excludeId ? { _id: { $ne: excludeId } } : {}) })
  }

  public async findCodesByIds(ids: string[]): Promise<string[]> {
    const permissions = await this.aggregate<{ code: string }>([
      { $match: { _id: { $in: ids.map((id) => new Types.ObjectId(id)) } } },
      { $project: { code: 1 } }
    ])
    return permissions.map((permission) => permission.code)
  }
}
