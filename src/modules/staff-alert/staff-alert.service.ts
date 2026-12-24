import { singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import { AccountService } from '~/modules/account/public'
import { PaymentStatsService, type OpenPaymentDto } from '~/modules/billing/public'
import { FORECAST_PERIOD_STATUS, ForecastService } from '~/modules/content/public'
import {
  NOTIFICATION_KIND,
  NOTIFICATION_REF_TYPE,
  NotificationService,
  type NotifyUserInput
} from '~/modules/notification/public'
import { AttemptStatsService } from '~/modules/practice/public'
import {
  forecastMissingTemplate,
  paymentOverdueTemplate,
  paymentUnderpaidTemplate,
  scoringFailingTemplate
} from './staff-alert-template.builder'
import { STAFF_ALERT_PERMISSION } from './staff-alert.constants'

type StaffAlert = Omit<NotifyUserInput, 'userId' | 'idempotencyKey'> & { key: string }

@singleton()
export class StaffAlertService {
  constructor(
    private readonly accountService: AccountService,
    private readonly paymentStatsService: PaymentStatsService,
    private readonly attemptStatsService: AttemptStatsService,
    private readonly forecastService: ForecastService,
    private readonly notificationService: NotificationService
  ) {}

  /** Tells the staff what waits for them. A repeated run tells nobody the same thing twice. */
  public async run(): Promise<void> {
    const checks = await Promise.allSettled([
      this.findPaymentAlerts().then((alerts) => this.send(STAFF_ALERT_PERMISSION.PAYMENT, alerts)),
      this.findScoringAlerts().then((alerts) => this.send(STAFF_ALERT_PERMISSION.SCORING, alerts)),
      this.findForecastAlerts().then((alerts) => this.send(STAFF_ALERT_PERMISSION.FORECAST, alerts))
    ])
    for (const check of checks) {
      if (check.status === 'rejected') logger.error('[StaffAlert] check failed', check.reason)
    }
  }

  private async findPaymentAlerts(): Promise<StaffAlert[]> {
    const { overdue, underpaid } = await this.paymentStatsService.findToHandle()
    const learners = await this.accountService.findSummaries([...overdue, ...underpaid].map(({ userId }) => userId))
    const withLearner = (payment: OpenPaymentDto) => {
      const learner = learners.get(payment.userId)
      return { ...payment, learner: learner?.fullName || learner?.email }
    }
    const refTo = ({ id, orderCode }: OpenPaymentDto) => ({
      refType: NOTIFICATION_REF_TYPE.PAYMENT,
      refId: id,
      refCode: `SP${orderCode}`
    })
    return [
      ...overdue.map((payment) => ({
        key: `payment-overdue:${payment.id}`,
        type: NOTIFICATION_KIND.PAYMENT_OVERDUE,
        ...paymentOverdueTemplate(withLearner(payment)),
        ...refTo(payment)
      })),
      ...underpaid.map((payment) => ({
        key: `payment-underpaid:${payment.id}`,
        type: NOTIFICATION_KIND.PAYMENT_UNDERPAID,
        ...paymentUnderpaidTemplate(withLearner(payment)),
        ...refTo(payment)
      }))
    ]
  }

  private async findScoringAlerts(): Promise<StaffAlert[]> {
    const streak = await this.attemptStatsService.findFailureStreak()
    if (!streak) return []
    return [
      {
        key: `scoring-failing:${streak.startId}`,
        type: NOTIFICATION_KIND.SCORING_FAILING,
        ...scoringFailingTemplate(streak.count)
      }
    ]
  }

  private async findForecastAlerts(): Promise<StaffAlert[]> {
    const { status, current, published } = await this.forecastService.getPeriodStatus()
    if (status === FORECAST_PERIOD_STATUS.CURRENT) return []
    return [
      {
        key: `forecast-missing:${current.year}-${current.quarter}`,
        type: NOTIFICATION_KIND.FORECAST_MISSING,
        ...forecastMissingTemplate(current, published)
      }
    ]
  }

  private async send(permission: string, alerts: StaffAlert[]): Promise<void> {
    if (alerts.length === 0) return
    const staffIds = await this.accountService.findStaffIds(permission)
    for (const { key, ...alert } of alerts) {
      for (const userId of staffIds) {
        await this.notificationService.notifyUser({ ...alert, userId, idempotencyKey: `${key}:${userId}` })
      }
    }
  }
}
