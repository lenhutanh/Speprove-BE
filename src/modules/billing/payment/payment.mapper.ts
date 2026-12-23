import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { PaymentType } from './payment.model'
import type { AccountSummaryDto } from '~/modules/account/public'
import { AdminPaymentResponseDto, PaymentResponseDto } from './payment.dto'
import { singleton } from 'tsyringe'

@singleton()
export class PaymentMapper extends BaseMapper<Entity<PaymentType>, PaymentResponseDto> {
  toResponse(entity: Entity<PaymentType>): PaymentResponseDto {
    return {
      id: entity.id,
      orderCode: entity.orderCode,
      amount: entity.amount,
      points: entity.points,
      status: entity.status,
      method: entity.method,
      expiresAt: entity.expiresAt,
      createdAt: entity.createdAt,
      qrCode: entity.qrCode,
      accountName: entity.accountName,
      accountNumber: entity.accountNumber,
      bin: entity.bin,
      description: entity.description
    }
  }

  toAdminResponse(entity: Entity<PaymentType>, user: AccountSummaryDto | null): AdminPaymentResponseDto {
    return {
      id: entity.id,
      orderCode: entity.orderCode,
      user,
      amount: entity.amount,
      points: entity.points,
      method: entity.method,
      status: entity.status,
      description: entity.description,
      externalId: entity.externalId,
      bankReferences: entity.bankReferences ?? [],
      createdAt: entity.createdAt,
      expiresAt: entity.expiresAt,
      paidAt: entity.paidAt ?? null
    }
  }
}
