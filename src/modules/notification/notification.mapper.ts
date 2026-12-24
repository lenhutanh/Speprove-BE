import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import { NotificationRefType, NotificationKind } from './notification.constants'
import { NotificationResponseDto } from './notification.dto'
import type { NotificationType } from './notification.model'

@singleton()
export class NotificationMapper extends BaseMapper<Entity<NotificationType>, NotificationResponseDto> {
  public toResponse(entity: Entity<NotificationType>): NotificationResponseDto {
    return {
      id: entity.id,
      type: entity.type as NotificationKind,
      title: entity.title,
      body: entity.body,
      refType: (entity.refType as NotificationRefType | undefined) ?? undefined,
      refId: entity.refId ?? undefined,
      refCode: entity.refCode ?? undefined,
      readAt: entity.readAt ?? null,
      createdAt: entity.createdAt
    }
  }
}
