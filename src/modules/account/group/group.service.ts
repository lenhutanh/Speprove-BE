import { inject, singleton } from 'tsyringe'
import { Entity } from '~/core/persistence/entity.util'
import type { GroupType } from './group.model'
import { IGroupRepository } from './group.repository.interface'
import { CreateGroupBodyType, UpdateGroupBodyType } from './group.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IPermissionRepository } from '../permission/permission.repository.interface'
import { IAccountRepository } from '../account.repository.interface'
import { Actor } from '~/core/security/token-payload.type'
import { GROUP_NAME, SYSTEM_GROUP_NAMES } from './group.constants'
import { GroupMapper } from './group.mapper'
import { GroupWithMemberCountDto } from './group.dto'
import { GROUP_TOKENS } from '~/modules/account/group/group.constants'
import { PERMISSION_TOKENS } from '~/modules/account/permission/permission.constants'
import { ACCOUNT_TOKENS } from '~/modules/account/account.constants'

@singleton()
export class GroupService {
  constructor(
    @inject(GROUP_TOKENS.IGroupRepository) private readonly groupRepository: IGroupRepository,
    @inject(PERMISSION_TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository,
    @inject(ACCOUNT_TOKENS.IAccountRepository) private readonly accountRepository: IAccountRepository,
    private readonly groupMapper: GroupMapper
  ) {}

  public async getList(): Promise<GroupWithMemberCountDto[]> {
    const groups = await this.groupRepository.findAllWithPermissions()
    const counts = await this.accountRepository.countByGroupIds(groups.map((group) => group.id))
    return groups.map((group) => this.groupMapper.toWithMemberCount(group, counts.get(group.id) ?? 0))
  }

  public async create(actor: Actor, data: CreateGroupBodyType): Promise<GroupWithMemberCountDto> {
    const existed = await this.groupRepository.findByName(data.name)
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Group name already exists')
    }

    const permissionIds = data.permissionIds ?? []
    await this.ensurePermissionsExist(permissionIds)
    await this.ensureActorHolds(actor, permissionIds)

    const group = await this.groupRepository.createWithPermissions({ ...data, permissionIds })
    return this.groupMapper.toWithMemberCount(group, 0)
  }

  public async getById(id: string): Promise<GroupWithMemberCountDto> {
    const group = await this.groupRepository.findByIdWithPermissions(id)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    return this.groupMapper.toWithMemberCount(group, await this.accountRepository.count({ groupId: id }))
  }

  public async update(actor: Actor, id: string, data: UpdateGroupBodyType): Promise<GroupWithMemberCountDto> {
    const current = await this.groupRepository.findById(id)
    if (!current) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    if (data.name !== undefined && data.name !== current.name && SYSTEM_GROUP_NAMES.includes(current.name)) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Cannot rename a system group')
    }

    if (data.name) {
      const existed = await this.groupRepository.findByName(data.name, id)
      if (existed) {
        throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Group name already exists')
      }
    }

    if (data.permissionIds) {
      const held = current.permissionIds.map(String)
      if (current.name === GROUP_NAME.ADMIN && !this.isSameSet(data.permissionIds, held)) {
        throw new AppError(ERROR_CODES.BAD_REQUEST, 'Cannot change permissions of the Admin group')
      }

      await this.ensurePermissionsExist(data.permissionIds)
      await this.ensureActorHolds(
        actor,
        data.permissionIds.filter((permissionId) => !held.includes(permissionId))
      )
    }

    const group = await this.groupRepository.updateWithPermissions(id, data)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    return this.groupMapper.toWithMemberCount(group, await this.accountRepository.count({ groupId: id }))
  }

  public async remove(id: string): Promise<void> {
    const group = await this.groupRepository.findById(id)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    if (SYSTEM_GROUP_NAMES.includes(group.name)) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Cannot delete system default group')
    }

    const assignedAccounts = await this.accountRepository.count({ groupId: id })
    if (assignedAccounts > 0) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Cannot delete group with assigned accounts')
    }

    await this.groupRepository.hardDeleteMany({ _id: id })
  }

  public async isAdminGroup(id: string): Promise<boolean> {
    const group = await this.groupRepository.findById(id)
    return group?.name === GROUP_NAME.ADMIN
  }

  public async ensureCanAssign(actor: Actor, id: string): Promise<void> {
    const group = await this.groupRepository.findByIdWithPermissions(id)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    const { permissions } = this.groupMapper.toResponse(group)
    if (!actor.isSuperAdmin && permissions.some((code) => !actor.permissions.includes(code))) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot assign a group with permissions you do not hold')
    }
  }

  public async countByPermission(): Promise<Map<string, number>> {
    return await this.groupRepository.countByPermission()
  }

  public async countHolding(permissionId: string): Promise<number> {
    return await this.groupRepository.count({ permissionIds: permissionId })
  }

  public async findIdsByPermission(code: string): Promise<string[]> {
    const permission = await this.permissionRepository.findOne({ code })
    return permission ? await this.groupRepository.findIdsByPermission(permission.id) : []
  }

  public async grantToAdmin(permissionId: string): Promise<void> {
    await this.groupRepository.updateOne({ name: GROUP_NAME.ADMIN }, { $addToSet: { permissionIds: permissionId } })
  }

  public async pullPermission(permissionId: string): Promise<number> {
    const { matched } = await this.groupRepository.updateMany(
      { permissionIds: permissionId },
      { $pull: { permissionIds: permissionId } }
    )
    return matched
  }

  public async findByName(name: string): Promise<Entity<GroupType> | null> {
    return await this.groupRepository.findByName(name)
  }

  private async ensureActorHolds(actor: Actor, permissionIds: string[]): Promise<void> {
    if (actor.isSuperAdmin || permissionIds.length === 0) return

    const codes = await this.permissionRepository.findCodesByIds([...new Set(permissionIds)])
    if (codes.some((code) => !actor.permissions.includes(code))) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Cannot grant a permission you do not hold')
    }
  }

  private isSameSet(a: string[], b: string[]): boolean {
    const left = new Set(a)
    return left.size === new Set(b).size && b.every((item) => left.has(item))
  }

  private async ensurePermissionsExist(permissionIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(permissionIds)]
    if (uniqueIds.length === 0) return

    const existingCount = await this.permissionRepository.countExistingIds(uniqueIds)
    if (existingCount !== uniqueIds.length) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'One or more permissions not found')
    }
  }
}
