import { QueryFilter, Types } from 'mongoose'
import { BaseRepository } from '~/core/persistence/base.repository'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { Payment, PaymentType } from './payment.model'
import { singleton } from 'tsyringe'
import { PAYMENT_STATUS, PaymentStatusType } from './payment.constants'
import { IPaymentRepository } from './payment.repository.interface'
import { PaymentListQuery, PaymentMatch } from './payment.type'
import { PAYMENT_LIST } from './payment.validation'

@singleton()
export class PaymentRepository extends BaseRepository<PaymentType> implements IPaymentRepository {
  constructor() {
    super(Payment)
  }

  public async listMatching(
    { page, limit, status }: PaymentListQuery,
    match: PaymentMatch
  ): Promise<Page<Entity<PaymentType>>> {
    const query = { page, limit, status }
    return await this.list(PAYMENT_LIST, query, this.matchFilter(match))
  }

  public async countByStatus(match: PaymentMatch): Promise<Record<PaymentStatusType, number>> {
    const rows = await this.aggregate<{ _id: PaymentStatusType; count: number }>([
      { $match: this.matchFilter(match) },
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ])
    const counts = new Map(rows.map((row) => [row._id, row.count]))
    const countOf = (status: PaymentStatusType) => counts.get(status) ?? 0
    return {
      pending: countOf(PAYMENT_STATUS.PENDING),
      success: countOf(PAYMENT_STATUS.SUCCESS),
      canceled: countOf(PAYMENT_STATUS.CANCELED),
      expired: countOf(PAYMENT_STATUS.EXPIRED)
    }
  }

  private matchFilter({ from, to, found }: PaymentMatch): QueryFilter<PaymentType> {
    const filter: QueryFilter<PaymentType> = {}
    if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) }
    if (found) {
      const { userIds, orderCode } = found
      filter.$or = [
        { userId: { $in: userIds.map((id) => new Types.ObjectId(id)) } },
        ...(orderCode === null ? [] : [{ orderCode }])
      ]
    }
    return filter
  }
}
