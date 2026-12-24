import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { CreateInput, Entity } from '~/core/persistence/entity.util'
import type { GroupType } from './group.model'
import type { UpdateGroupBodyType } from './group.type'

export interface IGroupRepository extends IBaseRepository<GroupType> {
  findAllWithPermissions(): Promise<Entity<GroupType>[]>
  findByIdWithPermissions(id: string): Promise<Entity<GroupType> | null>
  createWithPermissions(data: CreateInput<GroupType>): Promise<Entity<GroupType>>
  updateWithPermissions(id: string, data: UpdateGroupBodyType): Promise<Entity<GroupType> | null>
  countByPermission(): Promise<Map<string, number>>
  findIdsByPermission(permissionId: string): Promise<string[]>
  findByName(name: string, excludeId?: string): Promise<Entity<GroupType> | null>
}
