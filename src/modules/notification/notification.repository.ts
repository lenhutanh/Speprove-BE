import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { Notification, NotificationType } from './notification.model'
import { INotificationRepository } from './notification.repository.interface'

export class NotificationRepository extends BaseRepository<NotificationType> implements INotificationRepository {
  constructor() {
    super(Notification)
  }

  public async markAsRead(id: string, userId: string): Promise<Entity<NotificationType> | null> {
    const existing = await this.findOne({ _id: id, userId })
    if (!existing) return null
    if (existing.readAt) return existing

    return await this.updateOne({ _id: id, userId, readAt: null }, { $set: { readAt: new Date() } })
  }

  public async markAllAsRead(userId: string): Promise<number> {
    const result = await this.updateMany({ userId, readAt: null }, { $set: { readAt: new Date() } })
    return result.modified
  }

  public async countUnread(userId: string): Promise<number> {
    return await this.count({ userId, readAt: null })
  }
}
