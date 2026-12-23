import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { PermissionService } from '../permission/permission.service'
import { PermissionGroupResponseDto } from './permission-group.dto'
import { PermissionGroupMapper } from './permission-group.mapper'
import { IPermissionGroupRepository } from './permission-group.repository.interface'
import { CreatePermissionGroupBodyType, UpdatePermissionGroupBodyType } from './permission-group.type'
import { PERMISSION_GROUP_TOKENS } from './permission-group.constants'

@singleton()
export class PermissionGroupService {
  constructor(
    @inject(PERMISSION_GROUP_TOKENS.IPermissionGroupRepository)
    private readonly permissionGroupRepository: IPermissionGroupRepository,
    private readonly permissionService: PermissionService,
    private readonly permissionGroupMapper: PermissionGroupMapper
  ) {}

  public async getList(): Promise<PermissionGroupResponseDto[]> {
    const groups = await this.permissionGroupRepository.findMany({}, { limit: MAX_READ, sort: { name: 1 } })
    const permissions = await this.permissionService.getList()
    return groups.map((group) => this.permissionGroupMapper.toResponse(group, permissions))
  }

  public async create(data: CreatePermissionGroupBodyType): Promise<PermissionGroupResponseDto> {
    await this.ensureNameFree(data.name)
    const group = await this.permissionGroupRepository.create(data)
    return this.permissionGroupMapper.toResponse(group, [])
  }

  public async update(id: string, data: UpdatePermissionGroupBodyType): Promise<PermissionGroupResponseDto> {
    await this.ensureExists(id)
    await this.ensureNameFree(data.name, id)
    const group = await this.permissionGroupRepository.updateById(id, data)
    if (!group) throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    return this.permissionGroupMapper.toResponse(group, await this.permissionService.getList())
  }

  public async remove(id: string): Promise<void> {
    await this.ensureExists(id)
    if ((await this.permissionService.countByGroup(id)) > 0) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Cannot delete a permission group that still has permissions')
    }
    await this.permissionGroupRepository.hardDeleteMany({ _id: id })
  }

  private async ensureExists(id: string): Promise<void> {
    if (!(await this.permissionGroupRepository.findById(id)))
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
  }

  private async ensureNameFree(name: string, excludeId?: string): Promise<void> {
    const existed = await this.permissionGroupRepository.findOne({
      name,
      ...(excludeId ? { _id: { $ne: excludeId } } : {})
    })
    if (existed) throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission group name already exists')
  }
}
