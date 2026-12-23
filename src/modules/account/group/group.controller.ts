import { Request, Response } from 'express'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { StatusCodes } from 'http-status-codes'
import { injectable } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { GroupService } from '~/modules/account/group/group.service'

@injectable()
export class GroupController {
  constructor(private readonly groupService: GroupService) {}

  public async getList(_req: Request, res: Response) {
    const groups = await this.groupService.getList()
    return ResponseTransformer.success(res, groups, 'Get group list successfully')
  }

  public async create(req: AuthenticatedRequest, res: Response) {
    const group = await this.groupService.create(req.user, req.validated.body)
    return ResponseTransformer.success(res, group, 'Create group successfully', StatusCodes.CREATED)
  }

  public async getById(req: Request, res: Response) {
    const group = await this.groupService.getById(req.validated.params.id)
    return ResponseTransformer.success(res, group, 'Get group details successfully')
  }

  public async update(req: AuthenticatedRequest, res: Response) {
    const group = await this.groupService.update(req.user, req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, group, 'Update group successfully')
  }

  public async remove(req: Request, res: Response) {
    await this.groupService.remove(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete group successfully')
  }
}
