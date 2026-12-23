import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { TOKENS } from '~/core/di/di.constants'
import { isRoutePermission } from '~/core/security/route-permission.registry'
import { Actor } from '~/core/security/token-payload.type'
import { GroupService } from '../group/group.service'
import { IPermissionGroupRepository } from '../permission-group/permission-group.repository.interface'
import { PermissionMapper } from './permission.mapper'
import { PermissionResponseDto } from './permission.dto'
import { IPermissionRepository } from './permission.repository.interface'
import { CreatePermissionBodyType, UpdatePermissionBodyType } from './permission.type'
import { PERMISSION_TOKENS } from '~/modules/account/permission/permission.constants'
import { PERMISSION_GROUP_TOKENS } from '~/modules/account/permission-group/permission-group.constants'

@singleton()
export class PermissionService {
  constructor(
    @inject(PERMISSION_TOKENS.IPermissionRepository) private readonly permissionRepository: IPermissionRepository,
    @inject(PERMISSION_GROUP_TOKENS.IPermissionGroupRepository)
    private readonly permissionGroupRepository: IPermissionGroupRepository,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner,
    private readonly groupService: GroupService,
    private readonly permissionMapper: PermissionMapper
  ) {}

  public async getList(): Promise<PermissionResponseDto[]> {
    const permissions = await this.permissionRepository.findAllByCode()
    const groups = await this.permissionGroupRepository.findMany({}, { limit: MAX_READ })
    return this.permissionMapper.toResponseList(
      permissions,
      new Map(groups.map((group) => [group.id, group.name])),
      await this.groupService.countByPermission()
    )
  }

  public async countByGroup(permissionGroupId: string): Promise<number> {
    return await this.permissionRepository.count({ permissionGroupId })
  }

  public async create(data: CreatePermissionBodyType): Promise<PermissionResponseDto> {
    const group = await this.getGroup(data.permissionGroupId)
    await this.ensureUnique(data.code, data.name)

    return await this.transactionRunner.run(async () => {
      const created = await this.permissionRepository.create(data)
      await this.groupService.grantToAdmin(created.id)
      return this.permissionMapper.toResponse(created, group.name, await this.groupService.countHolding(created.id))
    })
  }

  public async update(actor: Actor, id: string, data: UpdatePermissionBodyType): Promise<PermissionResponseDto> {
    const current = await this.getById(id)
    if (data.code && data.code !== current.code) this.ensureCanChangeCode(actor, current.code, data.code)
    const group = await this.getGroup(data.permissionGroupId ?? String(current.permissionGroupId))
    await this.ensureUnique(data.code ?? current.code, data.name ?? current.name, id)

    const updated = await this.permissionRepository.updateById(id, data)
    if (!updated) throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission not found')
    return this.permissionMapper.toResponse(updated, group.name, await this.groupService.countHolding(id))
  }

  public async remove(id: string): Promise<{ removedFromGroups: number }> {
    const { code } = await this.getById(id)
    if (isRoutePermission(code)) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Cannot delete a permission that a route checks')
    }

    return await this.transactionRunner.run(async () => {
      await this.permissionRepository.hardDeleteMany({ _id: id })
      return { removedFromGroups: await this.groupService.pullPermission(id) }
    })
  }

  private ensureCanChangeCode(actor: Actor, from: string, to: string): void {
    if (isRoutePermission(from)) {
      throw new AppError(ERROR_CODES.CONFLICT, 'Cannot change the code of a permission that a route checks')
    }
    // Every group that holds the permission gains access to the routes of the new code.
    if (isRoutePermission(to) && !actor.isSuperAdmin) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only a super admin can change a code to one that a route checks')
    }
  }

  private async getById(id: string) {
    const permission = await this.permissionRepository.findById(id)
    if (!permission) throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission not found')
    return permission
  }

  private async getGroup(permissionGroupId: string) {
    const group = await this.permissionGroupRepository.findById(permissionGroupId)
    if (!group) throw new AppError(ERROR_CODES.NOT_FOUND, 'Permission group not found')
    return group
  }

  private async ensureUnique(code: string, name: string, excludeId?: string): Promise<void> {
    if (await this.permissionRepository.findDuplicate(code, name, excludeId)) {
      throw new AppError(ERROR_CODES.DUPLICATE_ENTRY, 'Permission code or name already exists')
    }
  }
}
