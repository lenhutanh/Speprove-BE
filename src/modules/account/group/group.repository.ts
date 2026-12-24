import { QueryFilter, Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { CreateInput, Entity } from '~/core/persistence/entity.util'
import { Group, GroupType } from './group.model'
import { IGroupRepository } from './group.repository.interface'
import { UpdateGroupBodyType } from './group.type'

const PERMISSIONS_CODE_POPULATE = { path: 'permissionIds', select: 'code' }

export class GroupRepository extends BaseRepository<GroupType> implements IGroupRepository {
  constructor() {
    super(Group)
  }

  public async findAllWithPermissions(): Promise<Entity<GroupType>[]> {
    return await this.findMany({}, { limit: MAX_READ, sort: { name: 1 }, populate: PERMISSIONS_CODE_POPULATE })
  }

  public async findByIdWithPermissions(id: string): Promise<Entity<GroupType> | null> {
    return await this.findById(id, { populate: PERMISSIONS_CODE_POPULATE })
  }

  public async createWithPermissions(data: CreateInput<GroupType>): Promise<Entity<GroupType>> {
    return await this.create(data, { populate: PERMISSIONS_CODE_POPULATE })
  }

  public async updateWithPermissions(id: string, data: UpdateGroupBodyType): Promise<Entity<GroupType> | null> {
    return await this.updateById(id, data, { populate: PERMISSIONS_CODE_POPULATE })
  }

  public async countByPermission(): Promise<Map<string, number>> {
    const rows = await this.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $unwind: '$permissionIds' },
      { $group: { _id: '$permissionIds', count: { $sum: 1 } } }
    ])
    return new Map(rows.map((row) => [String(row._id), row.count]))
  }

  public async findIdsByPermission(permissionId: string): Promise<string[]> {
    const groups = await this.findMany({ permissionIds: permissionId }, { select: '_id', limit: MAX_READ })
    return groups.map((group) => group.id)
  }

  public async findByName(name: string, excludeId?: string): Promise<Entity<GroupType> | null> {
    const filter: QueryFilter<GroupType> = excludeId ? { name, _id: { $ne: excludeId } } : { name }
    return await this.findOne(filter)
  }
}
