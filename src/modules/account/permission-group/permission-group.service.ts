import { inject, singleton } from 'tsyringe'
import { PERMISSION_TOKENS } from '~/modules/account/permission/permission.constants'
import { PERMISSION_GROUP_TOKENS } from '~/modules/account/permission-group/permission-group.constants'
import { IPermissionGroupRepository } from './permission-group.repository.interface'
import { CreatePermissionGroupBodyType, UpdatePermissionGroupBodyType } from './permission-group.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { IPermissionRepository } from '../permission/permission.repository.interface'
import { MAX_READ } from '~/core/persistence/base.repository.interface'

@singleton()
export class PermissionGroupService {
  constructor(
    @inject(PERMISSION_GROUP_TOKENS.IPermissionGroupRepository)
    private readonly permissionGroupRepository: IPermissionGroupRepository,
    @inject(PERMISSION_TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository
  ) {}

  public async getList() {
    return await this.permissionGroupRepository.findMany({}, { limit: MAX_READ, sort: { name: 1 } })
  }

  public async create(data: CreatePermissionGroupBodyType) {
    const existed = await this.permissionGroupRepository.findByName(data.name)
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission group already exists')
    }
    return await this.permissionGroupRepository.create(data)
  }

  public async getById(id: string) {
    const permissionGroup = await this.permissionGroupRepository.findById(id)
    if (!permissionGroup) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }
    return permissionGroup
  }

  public async update(id: string, data: UpdatePermissionGroupBodyType) {
    if (data.name) {
      const existed = await this.permissionGroupRepository.findByName(data.name, id)
      if (existed) {
        throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission group already exists')
      }
    }

    const permissionGroup = await this.permissionGroupRepository.updateById(id, data)
    if (!permissionGroup) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }
    return permissionGroup
  }

  public async remove(id: string) {
    const permissionGroup = await this.permissionGroupRepository.findById(id)
    if (!permissionGroup) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }

    const childPermissions = await this.permissionRepository.count({ permissionGroupId: id })
    if (childPermissions > 0) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Cannot delete permission group with existing permissions')
    }

    await this.permissionGroupRepository.softDelete(id)
  }
}
