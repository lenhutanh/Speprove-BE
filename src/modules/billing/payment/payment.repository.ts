import { QueryFilter, Types } from 'mongoose'
import { vietnamDay } from '~/core/persistence/aggregation.util'
import { BaseRepository } from '~/core/persistence/base.repository'
import { MAX_READ } from '~/core/persistence/base.repository.interface'
import { Entity } from '~/core/persistence/entity.util'
import { Page } from '~/core/persistence/list'
import { Payment, PaymentType } from './payment.model'
import { singleton } from 'tsyringe'
import { ORDER_CODE_LENGTH, OVERDUE_AFTER_MS, PAYMENT_STATUS, PaymentStatusType, RECONCILE } from './payment.constants'
import { IPaymentRepository } from './payment.repository.interface'
import { DayRevenue, PaymentListQuery, PaymentMatch, PaymentsToHandle } from './payment.type'
import { PAYMENT_LIST } from './payment.validation'

const orderCodeHolds = (digits: string): QueryFilter<PaymentType> =>
  digits.length >= ORDER_CODE_LENGTH
    ? { orderCode: Number(digits) }
    : { $expr: { $regexMatch: { input: { $toString: { $toLong: '$orderCode' } }, regex: digits } } }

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

  public async sumRevenueByDay(from: Date): Promise<DayRevenue[]> {
    return await this.aggregate<DayRevenue>([
      { $match: { status: PAYMENT_STATUS.SUCCESS, paidAt: { $gte: from } } },
      { $group: { _id: vietnamDay('$paidAt'), amount: { $sum: '$amount' } } },
      { $project: { _id: 0, date: '$_id', amount: 1 } }
    ])
  }

  public async countOverdue(expiredBefore: Date): Promise<number> {
    return await this.count({ status: PAYMENT_STATUS.PENDING, expiresAt: { $lt: expiredBefore } })
  }

  public async findToHandle(now: Date): Promise<PaymentsToHandle> {
    const windowStart = new Date(now.getTime() - RECONCILE.WINDOW_MS)
    const [overdue, underpaid] = await Promise.all([
      this.findMany(
        {
          status: PAYMENT_STATUS.PENDING,
          expiresAt: { $gte: windowStart, $lt: new Date(now.getTime() - OVERDUE_AFTER_MS) },
          amountPaid: null
        },
        { sort: { expiresAt: 1 }, limit: MAX_READ }
      ),
      this.findMany(
        {
          status: { $ne: PAYMENT_STATUS.SUCCESS },
          expiresAt: { $gte: windowStart, $lt: now },
          amountPaid: { $gt: 0 }
        },
        { sort: { expiresAt: 1 }, limit: MAX_READ }
      )
    ])
    return { overdue, underpaid }
  }

  private matchFilter({ from, to, found }: PaymentMatch): QueryFilter<PaymentType> {
    const filter: QueryFilter<PaymentType> = {}
    if (from || to) filter.createdAt = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) }
    if (found) {
      const { userIds, orderDigits } = found
      filter.$or = [
        { userId: { $in: userIds.map((id) => new Types.ObjectId(id)) } },
        ...(orderDigits ? [orderCodeHolds(orderDigits)] : [])
      ]
    }
    return filter
  }
}
