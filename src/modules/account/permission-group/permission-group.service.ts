import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IPermissionGroupRepository } from './permission-group.repository.interface'
import { CreatePermissionGroupBodyType, UpdatePermissionGroupBodyType } from './permission-group.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'

@singleton()
export class PermissionGroupService {
  constructor(
    @inject(TOKENS.IPermissionGroupRepository) private readonly permissionGroupRepository: IPermissionGroupRepository
  ) {}
  async createNew(data: CreatePermissionGroupBodyType) {
    const existed = await this.permissionGroupRepository.findOne({ name: data.name })
    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission group already exists')
    }
    return await this.permissionGroupRepository.create(data)
  }

  async getDetails(id: string) {
    const permissionGroup = await this.permissionGroupRepository.findById(id)
    if (!permissionGroup) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }
    return permissionGroup
  }

  async update(id: string, data: UpdatePermissionGroupBodyType) {
    const permission = await this.permissionGroupRepository.updateById(id, data)
    if (!permission) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }
    return permission
  }

  async remove(id: string) {
    const deleted = await this.permissionGroupRepository.softDelete(id)
    if (!deleted) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    }
  }
}
