import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { PaymentType } from './payment.model'

export type IPaymentRepository = IBaseRepository<PaymentType>
