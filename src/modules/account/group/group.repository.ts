import { QueryFilter } from 'mongoose'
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

  public async findByName(name: string, excludeId?: string): Promise<Entity<GroupType> | null> {
    const filter: QueryFilter<GroupType> = excludeId ? { name, _id: { $ne: excludeId } } : { name }
    return await this.findOne(filter)
  }

  public async pullPermission(permissionId: string): Promise<void> {
    await this.updateMany({ permissionIds: permissionId }, { $pull: { permissionIds: permissionId } })
  }
}
