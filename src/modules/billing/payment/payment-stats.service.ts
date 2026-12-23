import { inject, singleton } from 'tsyringe'
import { fillDays, periodOf, StatsDays, vietnamDate } from '~/core/utils/period.util'
import { watchSlow } from '~/core/utils/slow-read.util'
import { BILLING_TOKENS } from '../billing.constants'
import { OVERDUE_AFTER_MS } from './payment.constants'
import { PaymentStatsDto } from './payment.dto'
import { IPaymentRepository } from './payment.repository.interface'
import { DayRevenue } from './payment.type'

const sumAmounts = (rows: DayRevenue[]): number => rows.reduce((sum, row) => sum + row.amount, 0)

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
}
