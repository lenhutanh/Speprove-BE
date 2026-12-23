import { Response } from 'express'
import { singleton } from 'tsyringe'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { CreditLogAdminService } from './credit-log-admin.service'
import { CreditLogService } from './credit-log.service'
import { ResponseTransformer } from '~/core/http/response-transformer.util'

@singleton()
export class CreditLogController {
  constructor(
    private readonly creditLogService: CreditLogService,
    private readonly creditLogAdminService: CreditLogAdminService
  ) {}

  public async getList(req: AuthenticatedRequest, res: Response) {
    const result = await this.creditLogService.getList(req.user.id, req.validated.query)
    return ResponseTransformer.page(res, result, 'Get credit log list successfully')
  }

  public async getListForAdmin(req: AuthenticatedRequest, res: Response) {
    const result = await this.creditLogAdminService.getList(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get credit log list successfully')
  }
}
