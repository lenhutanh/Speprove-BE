import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IPermissionRepository } from './permission.repository.interface'
import { CreatePermissionBodyType, UpdatePermissionBodyType } from './permission.type'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { PERMISSION_LIST } from './permission.validation'

@singleton()
export class PermissionService {
  constructor(@inject(TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository) {}
  public async createNew(data: CreatePermissionBodyType) {
    const existed = await this.permissionRepository.findOne({
      $or: [{ name: data.name }, { pCode: data.pCode }]
    })

    if (existed) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission already exists')
    }

    return await this.permissionRepository.create(data)
  }

  public async getList() {
    return await this.permissionRepository.listAll(PERMISSION_LIST)
  }

  public async getDetails(id: string) {
    const permission = await this.permissionRepository.findById(id)
    if (!permission) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission not found')
    }
    return permission
  }

  public async update(id: string, data: UpdatePermissionBodyType) {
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
  }
}
