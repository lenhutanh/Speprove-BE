import { inject, singleton } from 'tsyringe'
import { getActorId } from '~/core/context/request-context'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { logger } from '~/core/logging/logger'
import { BILLING_TOKENS } from '../billing.constants'
import { PRICING_SEED } from './pricing.constants'
import { PricingMapper } from './pricing.mapper'
import { IPricingRuleRepository } from './pricing.repository.interface'
import type { PricingKey } from './pricing.type'

const ORDER = PRICING_SEED.map((rule) => `${rule.type}:${rule.part}`)
const orderOf = (rule: PricingKey) => ORDER.indexOf(`${rule.type}:${rule.part}`)

@singleton()
export class PricingService {
  constructor(
    @inject(BILLING_TOKENS.IPricingRuleRepository)
    private readonly pricingRepository: IPricingRuleRepository,
    private readonly pricingMapper: PricingMapper
  ) {}

  public async getList() {
    const rules = await this.pricingRepository.findMany({}, { limit: ORDER.length })
    return this.pricingMapper.toResponseList(rules).sort((a, b) => orderOf(a) - orderOf(b))
  }

  public async quote(key: PricingKey): Promise<number> {
    const rule = await this.pricingRepository.findOne({ type: key.type, part: key.part })
    if (!rule) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `No price for ${key.type} part ${key.part}`)
    }
    return rule.points
  }

  public async update(id: string, points: number) {
    const rule = await this.pricingRepository.findById(id)
    if (!rule) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Pricing rule not found')
    }

    const updated = await this.pricingRepository.updateById(id, { points })
    if (!updated) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Pricing rule not found')
    }

    logger.info('[Pricing] price changed', {
      actorId: getActorId(),
      type: rule.type,
      part: rule.part,
      from: rule.points,
      to: points
    })
    return this.pricingMapper.toResponse(updated)
  }
}
