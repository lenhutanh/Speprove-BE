import { Response } from 'express'
import { singleton } from 'tsyringe'
import { ResponseTransformer } from '~/core/http/response-transformer.util'
import { AuthenticatedRequest } from '~/core/types/request.type'
import { NotificationService } from './notification.service'

@singleton()
export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  public async getList(req: AuthenticatedRequest, res: Response) {
    const result = await this.notificationService.getList(req.user.id, req.validated.query)
    return ResponseTransformer.page(res, result, 'Get notifications successfully')
  }

  public async getUnreadCount(req: AuthenticatedRequest, res: Response) {
    const result = await this.notificationService.getUnreadCount(req.user.id)
    return ResponseTransformer.success(res, result, 'Get unread notification count successfully')
  }

  public async markAsRead(req: AuthenticatedRequest, res: Response) {
    const result = await this.notificationService.markAsRead(req.user.id, req.validated.params.id)
    return ResponseTransformer.success(res, result, 'Notification marked as read')
  }

  public async markAllAsRead(req: AuthenticatedRequest, res: Response) {
    const result = await this.notificationService.markAllAsRead(req.user.id)
    return ResponseTransformer.success(res, result, 'All notifications marked as read')
  }
}
