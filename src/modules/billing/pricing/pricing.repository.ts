import { BaseRepository } from '~/core/persistence/base.repository'
import { PricingRule, PricingRuleType } from './pricing.model'
import { IPricingRuleRepository } from './pricing.repository.interface'

export class PricingRuleRepository extends BaseRepository<PricingRuleType> implements IPricingRuleRepository {
  constructor() {
    super(PricingRule)
  }
}
