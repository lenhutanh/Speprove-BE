import { BaseMapper } from '~/core/persistence/base.mapper'
import { Entity } from '~/core/persistence/entity.util'
import type { PaymentType } from './payment.model'
import { PaymentResponseDto } from './payment.dto'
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
}
