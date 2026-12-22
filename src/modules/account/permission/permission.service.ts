import { inject, singleton } from 'tsyringe'
import { GROUP_TOKENS } from '~/modules/account/group/group.constants'
import { PERMISSION_TOKENS } from '~/modules/account/permission/permission.constants'
import { PERMISSION_GROUP_TOKENS } from '~/modules/account/permission-group/permission-group.constants'
import { IPermissionRepository } from './permission.repository.interface'
import { CreatePermissionBodyType, UpdatePermissionBodyType } from './permission.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { PERMISSION_LIST } from './permission.validation'
import { IPermissionGroupRepository } from '../permission-group/permission-group.repository.interface'
import { IGroupRepository } from '../group/group.repository.interface'

@singleton()
export class PermissionService {
  constructor(
    @inject(PERMISSION_TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository,
    @inject(PERMISSION_GROUP_TOKENS.IPermissionGroupRepository)
    private readonly permissionGroupRepository: IPermissionGroupRepository,
    @inject(GROUP_TOKENS.IGroupRepository) private readonly groupRepository: IGroupRepository
  ) {}

  public async create(data: CreatePermissionBodyType) {
    const existed = await this.permissionRepository.findDuplicate({ name: data.name, code: data.code })
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission already exists')
    }

    await this.ensurePermissionGroupExists(data.permissionGroupId)

    return await this.permissionRepository.create(data)
  }

  public async getList() {
    return await this.permissionRepository.listAll(PERMISSION_LIST)
  }

  public async getById(id: string) {
    const permission = await this.permissionRepository.findById(id)
    if (!permission) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission not found')
    }
    return permission
  }

  public async update(id: string, data: UpdatePermissionBodyType) {
    const existed = await this.permissionRepository.findDuplicate({ name: data.name, code: data.code }, id)
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission already exists')
    }

    if (data.permissionGroupId) {
      await this.ensurePermissionGroupExists(data.permissionGroupId)
    }

    const permission = await this.permissionRepository.updateById(id, data)
    if (!permission) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission not found')
    }
    return permission
  }

  public async remove(id: string) {
    const deleted = await this.permissionRepository.softDelete(id)
    if (!deleted) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission not found')
    }

    await this.groupRepository.pullPermission(id)
  }

  private async ensurePermissionGroupExists(permissionGroupId: string): Promise<void> {
    const group = await this.permissionGroupRepository.findById(permissionGroupId)
    if (!group) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }
  }
}
