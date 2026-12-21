import { Request, Response } from 'express'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { PricingService } from './pricing.service'

@singleton()
export class PricingController {
  constructor(private readonly pricingService: PricingService) {}

  public async getList(_req: Request, res: Response) {
    const rules = await this.pricingService.getList()
    return ResponseTransformer.success(res, rules, 'Get pricing successfully')
  }

  public async update(req: Request, res: Response) {
    const { params, body } = req.validated
    const rule = await this.pricingService.update(params.id, body.points)
    return ResponseTransformer.success(res, rule, 'Update pricing successfully')
  }
}
