import { inject, singleton } from 'tsyringe'
import { ACCOUNT_TOKENS } from '~/modules/account/account.constants'
import { GROUP_TOKENS } from '~/modules/account/group/group.constants'
import { PERMISSION_TOKENS } from '~/modules/account/permission/permission.constants'
import { IGroupRepository } from './group.repository.interface'
import { CreateGroupBodyType, UpdateGroupBodyType } from './group.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IPermissionRepository } from '../permission/permission.repository.interface'
import { IAccountRepository } from '../account.repository.interface'
import { SYSTEM_GROUP_NAMES } from './group.constants'
import { GroupMapper } from './group.mapper'

@singleton()
export class GroupService {
  constructor(
    @inject(GROUP_TOKENS.IGroupRepository) private readonly groupRepository: IGroupRepository,
    @inject(PERMISSION_TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository,
    @inject(ACCOUNT_TOKENS.IAccountRepository) private readonly accountRepository: IAccountRepository,
    private readonly groupMapper: GroupMapper
  ) {}

  public async getList() {
    const groups = await this.groupRepository.findAllWithPermissions()
    return this.groupMapper.toResponseList(groups)
  }

  public async create(data: CreateGroupBodyType) {
    const existed = await this.groupRepository.findByName(data.name)
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Group name already exists')
    }

    const permissionIds = data.permissionIds ?? []
    await this.ensurePermissionsExist(permissionIds)

    const group = await this.groupRepository.createWithPermissions({ ...data, permissionIds })
    return this.groupMapper.toResponse(group)
  }

  public async getById(id: string) {
    const group = await this.groupRepository.findByIdWithPermissions(id)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    return this.groupMapper.toResponse(group)
  }

  public async update(id: string, data: UpdateGroupBodyType) {
    if (data.name) {
      const existed = await this.groupRepository.findByName(data.name, id)
      if (existed) {
        throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Group name already exists')
      }
    }

    if (data.permissionIds) {
      await this.ensurePermissionsExist(data.permissionIds)
    }

    const group = await this.groupRepository.updateWithPermissions(id, data)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Group not found')
    }

    return this.groupMapper.toResponse(group)
  }

  public async remove(id: string) {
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

    await this.groupRepository.softDelete(id)
  }

  public async findByName(name: string) {
    return await this.groupRepository.findByName(name)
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
