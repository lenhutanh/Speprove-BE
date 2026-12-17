import { NotificationRefType, NotificationKind } from './notification.constants'

export interface NotificationResponseDto {
  id: string
  type: NotificationKind
  title: string
  body: string
  refType?: NotificationRefType
  refId?: string
  readAt: Date | null
  createdAt: Date
}

export interface NotifyUserInput {
  userId: string
  type: NotificationKind
  title: string
  body: string
  refType?: NotificationRefType
  refId?: string
  idempotencyKey?: string
  push?: boolean
}

export interface PaymentSucceededInput {
  userId: string
  paymentId: string
  credits: number
}

export interface MockTestCompletedInput {
  userId: string
  mockTestId: string
}

export interface AssessmentRefundedInput {
  userId: string
  refType: 'attempt' | 'mock_test'
  refId: string
}
