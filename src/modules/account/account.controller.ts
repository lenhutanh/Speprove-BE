import { Request, Response } from 'express'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { singleton } from 'tsyringe'
import { AccountService } from './account.service'
import { AuthenticatedRequest } from '~/core/types/request.type'

@singleton()
export class AccountController {
  constructor(private readonly accountService: AccountService) {}

  public async getList(req: Request, res: Response) {
    const accounts = await this.accountService.getList(req.validated.query)
    return ResponseTransformer.page(res, accounts, 'Get account list successfully')
  }

  public async getMe(req: AuthenticatedRequest, res: Response) {
    const result = await this.accountService.getMe(req.user.id)
    return ResponseTransformer.success(res, result, 'Get me successfully')
  }

  public async updateProfile(req: AuthenticatedRequest, res: Response) {
    const result = await this.accountService.updateProfile(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, result, 'Update profile successfully')
  }

  public async updateSelectedVoice(req: AuthenticatedRequest, res: Response) {
    await this.accountService.updateSelectedVoice(req.user.id, req.validated.body)
    return ResponseTransformer.successNoData(res, 'Select voice successfully')
  }
}
