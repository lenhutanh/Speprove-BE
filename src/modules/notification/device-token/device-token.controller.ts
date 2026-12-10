import { Response } from 'express'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { DeviceTokenService } from './device-token.service'

@singleton()
export class DeviceTokenController {
  constructor(private readonly deviceTokenService: DeviceTokenService) {}

  public async register(req: AuthenticatedRequest, res: Response) {
    const result = await this.deviceTokenService.register(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, result, 'Device token registered successfully')
  }

  public async remove(req: AuthenticatedRequest, res: Response) {
    const result = await this.deviceTokenService.remove(req.user.id, req.validated.body)
    return ResponseTransformer.success(res, result, 'Device token removed successfully')
  }
}
