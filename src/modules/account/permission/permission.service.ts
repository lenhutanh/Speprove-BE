import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { StatusCodes } from 'http-status-codes'
import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { IPermissionRepository } from './permission.repository.interface'
import { CreatePermissionBodyType, UpdatePermissionBodyType } from './permission.type'
import { AppError } from '~/core/errors/app.error'

@singleton()
export class PermissionService {
  constructor(@inject(TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository) {}
  public async createNew(data: CreatePermissionBodyType) {
    const existed = await this.permissionRepository.findOne({
      $or: [{ name: data.name }, { pCode: data.pCode }]
    })

    if (existed) {
      throw new AppError('Permission already exists', StatusCodes.CONFLICT)
    }

    return await this.permissionRepository.create(data)
  }

  public async getList() {
    return await this.permissionRepository.findMany({}, { limit: MAX_READ })
  }

  public async getDetails(id: string) {
    const permission = await this.permissionRepository.findById(id)
    if (!permission) {
      throw new AppError('Permission not found', StatusCodes.NOT_FOUND)
    }
    return permission
  }

  public async update(id: string, data: UpdatePermissionBodyType) {
    const permission = await this.permissionRepository.updateById(id, data)
    if (!permission) {
      throw new AppError('Permission not found', StatusCodes.NOT_FOUND)
    }
    return permission
  }

  public async remove(id: string) {
    const deleted = await this.permissionRepository.softDelete(id)
    if (!deleted) {
      throw new AppError('Permission not found', StatusCodes.NOT_FOUND)
    }
  }
}
