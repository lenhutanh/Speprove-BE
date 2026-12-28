import { inject, singleton } from 'tsyringe'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AppError } from '~/core/errors/app.error'
import { logger } from '~/core/logging/logger'
import { Page } from '~/core/persistence/list'
import { isDuplicateKeyError } from '~/core/persistence/database-error.util'
import { InAppChannel } from './channels/in-app/in-app.channel'
import { NOTIFICATION_KIND, NOTIFICATION_REF_TYPE, NOTIFICATION_TOKENS } from './notification.constants'
import {
  AssessmentRefundedInput,
  CompletedTestKind,
  LevelTestFailedInput,
  MockTestCompletedInput,
  NotificationResponseDto,
  NotifyUserInput,
  PaymentSucceededInput
} from './notification.dto'
import { NotificationMapper } from './notification.mapper'
import { INotificationRepository } from './notification.repository.interface'
import { GetListNotificationQuery, NOTIFICATION_LIST } from './notification.validation'
import { NotificationProducer } from './jobs/notification.producer'
import { registerOtpTemplate } from './templates/mail-template.builder'
import {
  assessmentRefundedTemplate,
  levelTestCompletedTemplate,
  levelTestFailedTemplate,
  mockTestCompletedTemplate,
  paymentSucceededTemplate,
  stageTestCompletedTemplate
} from './templates/notification-template.builder'

const COMPLETED_TEMPLATES: Record<CompletedTestKind, () => { title: string; body: string }> = {
  mock: mockTestCompletedTemplate,
  level: levelTestCompletedTemplate,
  stage: stageTestCompletedTemplate
}

@singleton()
export class NotificationService {
  constructor(
    @inject(NOTIFICATION_TOKENS.INotificationRepository)
    private readonly notificationRepository: INotificationRepository,
    private readonly notificationMapper: NotificationMapper,
    private readonly inAppChannel: InAppChannel,
    private readonly notificationProducer: NotificationProducer
  ) {}

  public async sendOtp(email: string, otp: string): Promise<void> {
    const { subject, htmlContent } = registerOtpTemplate(otp)
    await this.notificationProducer.sendOtp({
      to: email,
      subject,
      htmlContent
    })
  }

  public async notifyUser(input: NotifyUserInput): Promise<NotificationResponseDto | null> {
    try {
      if (input.idempotencyKey) {
        const existing = await this.notificationRepository.findOne({ idempotencyKey: input.idempotencyKey })
        if (existing) {
          return this.notificationMapper.toResponse(existing)
        }
      }

      const created = await this.notificationRepository.create({
        userId: input.userId,
        type: input.type,
        title: input.title,
        body: input.body,
        refType: input.refType,
        refId: input.refId,
        refCode: input.refCode,
        readAt: null,
        ...(input.idempotencyKey && { idempotencyKey: input.idempotencyKey })
      })

      const dto = this.notificationMapper.toResponse(created)
      this.inAppChannel.send(input.userId, dto)

      if (input.push !== false) {
        await this.queuePush(input.userId, dto)
      }

      return dto
    } catch (error) {
      if (input.idempotencyKey && isDuplicateKeyError(error)) {
        const existing = await this.notificationRepository
          .findOne({ idempotencyKey: input.idempotencyKey })
          .catch(() => null)
        return existing ? this.notificationMapper.toResponse(existing) : null
      }

      logger.error('[NotificationService] Failed to notify user', {
        userId: input.userId,
        type: input.type,
        idempotencyKey: input.idempotencyKey,
        error: error instanceof Error ? error.message : String(error)
      })
      return null
    }
  }

  public async notifyPaymentSucceeded(input: PaymentSucceededInput): Promise<void> {
    await this.notifyUser({
      userId: input.userId,
      type: NOTIFICATION_KIND.PAYMENT_SUCCEEDED,
      ...paymentSucceededTemplate(input.credits),
      refType: NOTIFICATION_REF_TYPE.PAYMENT,
      refId: input.paymentId,
      idempotencyKey: `payment-succeeded:${input.paymentId}`
    })
  }

  public async notifyMockTestCompleted(input: MockTestCompletedInput): Promise<void> {
    await this.notifyUser({
      userId: input.userId,
      type: NOTIFICATION_KIND.MOCK_TEST_COMPLETED,
      ...COMPLETED_TEMPLATES[input.kind](),
      refType: NOTIFICATION_REF_TYPE.MOCK_TEST,
      refId: input.mockTestId,
      idempotencyKey: `mock-test-completed:${input.mockTestId}`
    })
  }

  public async notifyLevelTestFailed(input: LevelTestFailedInput): Promise<void> {
    await this.notifyUser({
      userId: input.userId,
      type: NOTIFICATION_KIND.LEVEL_TEST_FAILED,
      ...levelTestFailedTemplate(),
      refType: NOTIFICATION_REF_TYPE.MOCK_TEST,
      refId: input.mockTestId,
      idempotencyKey: `level-test-failed:${input.mockTestId}`
    })
  }

  public async notifyAssessmentRefunded(input: AssessmentRefundedInput): Promise<void> {
    await this.notifyUser({
      userId: input.userId,
      type: NOTIFICATION_KIND.ASSESSMENT_FAILED_REFUNDED,
      ...assessmentRefundedTemplate(),
      refType: input.refType === 'attempt' ? NOTIFICATION_REF_TYPE.ATTEMPT : NOTIFICATION_REF_TYPE.MOCK_TEST,
      refId: input.refId,
      idempotencyKey: `refund:${input.refType}:${input.refId}`
    })
  }

  private async queuePush(userId: string, notification: NotificationResponseDto): Promise<void> {
    await this.notificationProducer.sendPush({
      userId,
      notificationId: notification.id,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      refType: notification.refType,
      refId: notification.refId,
      refCode: notification.refCode
    })
  }

  public async getList(userId: string, query: GetListNotificationQuery): Promise<Page<NotificationResponseDto>> {
    const { unreadOnly, ...listQuery } = query
    const where: Record<string, unknown> = { userId }
    if (unreadOnly === true) {
      where.readAt = null
    }

    const page = await this.notificationRepository.list(NOTIFICATION_LIST, listQuery, where)
    return {
      data: this.notificationMapper.toResponseList(page.data),
      meta: page.meta
    }
  }

  public async getUnreadCount(userId: string): Promise<{ count: number }> {
    const count = await this.notificationRepository.countUnread(userId)
    return { count }
  }

  public async markAsRead(userId: string, notificationId: string): Promise<NotificationResponseDto> {
    const updated = await this.notificationRepository.markAsRead(notificationId, userId)
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Notification not found')
    }
    return this.notificationMapper.toResponse(updated)
  }

  public async markAllAsRead(userId: string): Promise<{ modifiedCount: number }> {
    const modifiedCount = await this.notificationRepository.markAllAsRead(userId)
    return { modifiedCount }
  }
}
