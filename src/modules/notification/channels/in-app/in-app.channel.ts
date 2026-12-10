import { singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { SocketService } from '~/core/realtime/socket.service'
import { SOCKET_NOTIFICATION_EVENTS } from '../../notification.constants'
import { NotificationResponseDto } from '../../notification.dto'

@singleton()
export class InAppChannel {
  constructor(private readonly socketService: SocketService) {}

  public send(userId: string, notification: NotificationResponseDto): void {
    try {
      this.socketService.emit(userId, SOCKET_NOTIFICATION_EVENTS.NEW, notification)
    } catch (error) {
      logger.warn('[Notification:InApp] Failed to emit socket notification', {
        userId,
        notificationId: notification.id,
        error: error instanceof Error ? error.message : String(error)
      })
    }
  }
}
