import { Request, Response } from 'express'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { singleton } from 'tsyringe'
import { AccountService } from './account.service'
import { AccountStatsService } from './account-stats.service'
import { AuthenticatedRequest } from '~/core/types/request.type'

@singleton()
export class AccountController {
  constructor(
    private readonly accountService: AccountService,
    private readonly accountStatsService: AccountStatsService
  ) {}

  public async getList(req: Request, res: Response) {
    const accounts = await this.accountService.getList(req.validated.query)
    return ResponseTransformer.page(res, accounts, 'Get account list successfully')
  }

  public async getStats(req: Request, res: Response) {
    const stats = await this.accountStatsService.getStats(req.validated.query.days)
    return ResponseTransformer.success(res, stats, 'Get account stats successfully')
  }

  public async getById(req: Request, res: Response) {
    const result = await this.accountService.getById(req.validated.params.id)
    return ResponseTransformer.success(res, result, 'Get account details successfully')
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

  public async updateStatus(req: AuthenticatedRequest, res: Response) {
    const result = await this.accountService.updateStatus(req.user, req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, result, 'Update account status successfully')
  }

  public async updateGroup(req: AuthenticatedRequest, res: Response) {
    const result = await this.accountService.updateGroup(req.user, req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, result, 'Update account group successfully')
  }

  public async remove(req: AuthenticatedRequest, res: Response) {
    await this.accountService.remove(req.user, req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete account successfully')
  }
}
