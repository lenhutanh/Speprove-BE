import { container } from 'tsyringe'
import { BILLING_TOKENS } from './billing.constants'
import { CreditLogRepository } from './wallet/credit-log.repository'
import { CreditPackageRepository } from './package/credit-package.repository'
import { PayOSProvider } from './payment/adapters/payos.provider'
import { PaymentRepository } from './payment/payment.repository'
import { PricingRuleRepository } from './pricing/pricing.repository'

export const registerBillingModule = () => {
  container.registerSingleton(BILLING_TOKENS.IPaymentRepository, PaymentRepository)
  container.registerSingleton(BILLING_TOKENS.ICreditPackageRepository, CreditPackageRepository)
  container.registerSingleton(BILLING_TOKENS.ICreditLogRepository, CreditLogRepository)
  container.registerSingleton(BILLING_TOKENS.IPricingRuleRepository, PricingRuleRepository)
  container.registerSingleton(BILLING_TOKENS.IPaymentProvider, PayOSProvider)
}
