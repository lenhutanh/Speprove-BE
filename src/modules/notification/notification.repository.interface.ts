import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import type { NotificationType } from './notification.model'

export interface INotificationRepository extends IBaseRepository<NotificationType> {
  markAsRead(id: string, userId: string): Promise<Entity<NotificationType> | null>
  markAllAsRead(userId: string): Promise<number>
  countUnread(userId: string): Promise<number>
}
