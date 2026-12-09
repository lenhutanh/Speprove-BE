import { Request, Response } from 'express'
import { singleton } from 'tsyringe'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { PaymentService } from './payment.service'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { StatusCodes } from 'http-status-codes'

@singleton()
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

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
}
