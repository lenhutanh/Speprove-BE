import { NotificationRefType, NotificationKind } from '../notification.constants'

export interface SendEmailJobData {
  to: string
  subject: string
  htmlContent: string
}

export interface SendPushJobData {
  userId: string
  notificationId: string
  type: NotificationKind
  title: string
  body: string
  refType?: NotificationRefType
  refId?: string
  refCode?: string
  fids?: string[]
}
