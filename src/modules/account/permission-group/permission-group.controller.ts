import { Request, Response } from 'express'
import { StatusCodes } from 'http-status-codes'
import { injectable } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { PermissionGroupService } from './permission-group.service'

@injectable()
export class PermissionGroupController {
  constructor(private readonly permissionGroupService: PermissionGroupService) {}

  public async getList(_req: Request, res: Response) {
    const groups = await this.permissionGroupService.getList()
    return ResponseTransformer.success(res, groups, 'Get permission group list successfully')
  }

  public async create(req: Request, res: Response) {
    const group = await this.permissionGroupService.create(req.validated.body)
    return ResponseTransformer.success(res, group, 'Create permission group successfully', StatusCodes.CREATED)
  }

  public async update(req: Request, res: Response) {
    const group = await this.permissionGroupService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, group, 'Update permission group successfully')
  }

  public async remove(req: Request, res: Response) {
    await this.permissionGroupService.remove(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete permission group successfully')
  }
}
