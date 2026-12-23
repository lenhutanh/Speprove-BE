import { Request, Response } from 'express'
import { singleton } from 'tsyringe'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { PaymentAdminService } from './payment-admin.service'
import { PaymentStatsService } from './payment-stats.service'
import { PaymentService } from './payment.service'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { StatusCodes } from 'http-status-codes'

@singleton()
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly paymentAdminService: PaymentAdminService,
    private readonly paymentStatsService: PaymentStatsService
  ) {}

  public async webhookPayOS(req: Request, res: Response) {
    await this.paymentService.handleWebhook(req.body)
    return ResponseTransformer.success(res)
  }

  public async create(req: AuthenticatedRequest, res: Response) {
    const { payment, reused } = await this.paymentService.create(req.user.id, req.validated.body)
    return ResponseTransformer.success(
      res,
      payment,
      'Create payment successfully',
      reused ? StatusCodes.OK : StatusCodes.CREATED
    )
  }

  public async getDetails(req: AuthenticatedRequest, res: Response) {
    const payment = await this.paymentService.getDetails(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, payment, 'Get payment details successfully')
  }

  public async getListForAdmin(req: AuthenticatedRequest, res: Response) {
    const result = await this.paymentAdminService.getList(req.validated.query)
    return ResponseTransformer.page(res, result, 'Get payment list successfully')
  }

  public async getSummary(req: AuthenticatedRequest, res: Response) {
    const summary = await this.paymentAdminService.getSummary(req.validated.query)
    return ResponseTransformer.success(res, summary, 'Get payment summary successfully')
  }

  public async getStats(req: AuthenticatedRequest, res: Response) {
    const stats = await this.paymentStatsService.getStats(req.validated.query.days)
    return ResponseTransformer.success(res, stats, 'Get payment stats successfully')
  }

  public async recheck(req: AuthenticatedRequest, res: Response) {
    const result = await this.paymentAdminService.recheck(req.validated.params.id)
    return ResponseTransformer.success(res, result, 'Check payment successfully')
  }
}
