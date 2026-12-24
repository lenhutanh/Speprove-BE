import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { PaymentStatusType } from './payment.constants'
import type { PaymentType } from './payment.model'
import { DayRevenue, PaymentListQuery, PaymentMatch, PaymentsToHandle } from './payment.type'

export interface IPaymentRepository extends IBaseRepository<PaymentType> {
  listMatching(query: PaymentListQuery, match: PaymentMatch): Promise<Page<Entity<PaymentType>>>
  countByStatus(match: PaymentMatch): Promise<Record<PaymentStatusType, number>>
  sumRevenueByDay(from: Date): Promise<DayRevenue[]>
  countOverdue(expiredBefore: Date): Promise<number>
  findToHandle(now: Date): Promise<PaymentsToHandle>
}
