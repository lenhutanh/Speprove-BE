import { singleton } from 'tsyringe'
import { CreditPackageService } from './credit-package.service'
import { Request, Response } from 'express'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { StatusCodes } from 'http-status-codes'

@singleton()
export class CreditPackageController {
  constructor(private readonly creditPackageService: CreditPackageService) {}

  public async getList(_req: Request, res: Response) {
    const result = await this.creditPackageService.getList()
    return ResponseTransformer.success(res, result, 'Get all credit packages successfully')
  }

  public async listAll(_req: Request, res: Response) {
    const result = await this.creditPackageService.listAll()
    return ResponseTransformer.success(res, result, 'Get every credit package successfully')
  }

  public async create(req: Request, res: Response) {
    const creditPackage = await this.creditPackageService.create(req.validated.body)
    return ResponseTransformer.success(res, creditPackage, 'Create credit package successfully', StatusCodes.CREATED)
  }

  public async update(req: Request, res: Response) {
    const creditPackage = await this.creditPackageService.update(req.validated.params.id, req.validated.body)
    return ResponseTransformer.success(res, creditPackage, 'Update credit package successfully')
  }

  public async setStatus(req: Request, res: Response) {
    const creditPackage = await this.creditPackageService.setStatus(req.validated.params.id, req.validated.body.status)
    return ResponseTransformer.success(res, creditPackage, 'Update credit package status successfully')
  }

  public async deleteDraft(req: Request, res: Response) {
    await this.creditPackageService.deleteDraft(req.validated.params.id)
    return ResponseTransformer.successNoData(res, 'Delete draft credit package successfully')
  }
}
