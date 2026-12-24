import { inject, singleton } from 'tsyringe'
import { fillDays, periodOf, StatsDays, vietnamDate } from '~/core/utils/period.util'
import { Entity } from '~/core/persistence/entity.util'
import { watchSlow } from '~/core/utils/slow-read.util'
import { BILLING_TOKENS } from '../billing.constants'
import { OVERDUE_AFTER_MS } from './payment.constants'
import { OpenPaymentDto, PaymentsToHandleDto, PaymentStatsDto } from './payment.dto'
import type { PaymentType } from './payment.model'
import { IPaymentRepository } from './payment.repository.interface'
import { DayRevenue } from './payment.type'

const sumAmounts = (rows: DayRevenue[]): number => rows.reduce((sum, row) => sum + row.amount, 0)

const toOpenPayment = ({ id, userId, orderCode, amount, amountPaid }: Entity<PaymentType>): OpenPaymentDto => ({
  id,
  userId,
  orderCode,
  amount,
  amountPaid: amountPaid ?? 0
})

@singleton()
export class PaymentStatsService {
  constructor(@inject(BILLING_TOKENS.IPaymentRepository) private readonly paymentRepository: IPaymentRepository) {}

  public async getStats(days: StatsDays): Promise<PaymentStatsDto> {
    const period = periodOf(days)
    const [rows, overdue] = await watchSlow('payment', days, () =>
      Promise.all([
        this.paymentRepository.sumRevenueByDay(period.previousFrom),
        this.paymentRepository.countOverdue(new Date(Date.now() - OVERDUE_AFTER_MS))
      ])
    )

    const firstDate = vietnamDate(period.from)
    return {
      revenue: {
        current: sumAmounts(rows.filter((row) => row.date >= firstDate)),
        previous: sumAmounts(rows.filter((row) => row.date < firstDate))
      },
      days: fillDays(period, rows, (date) => ({ date, amount: 0 })),
      overdue
    }
  }

  /** Payments that do not settle by themselves: no answer for too long, or less money than the price. */
  public async findToHandle(): Promise<PaymentsToHandleDto> {
    const { overdue, underpaid } = await this.paymentRepository.findToHandle(new Date())
    return { overdue: overdue.map(toOpenPayment), underpaid: underpaid.map(toOpenPayment) }
  }
}
