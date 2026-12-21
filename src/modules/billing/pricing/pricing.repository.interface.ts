import { IBaseRepository } from '~/core/persistence/base.repository.interface'
import type { PricingRuleType } from './pricing.model'

export type IPricingRuleRepository = IBaseRepository<PricingRuleType>
