import { delay, inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { AccountService } from '~/modules/account/public'
import { PricingService } from '../pricing/pricing.service'
import type { PricingKey } from '../pricing/pricing.type'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE, CreditLogKind } from './credit-log.constants'
import { CreditLogService } from './credit-log.service'
import { LedgerNote, LedgerRef } from './credit-log.type'

type WalletCall = { userId: string }

@singleton()
export class WalletService {
  constructor(
    // account and billing import each other until the signup gift moves to auth, so both ends are delayed
    @inject(delay(() => AccountService)) private readonly accountService: AccountService,
    private readonly creditLogService: CreditLogService,
    private readonly pricingService: PricingService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async charge(input: WalletCall & LedgerRef & LedgerNote & { pricing: PricingKey }): Promise<void> {
    await this.apply(input, CREDIT_LOG_TYPE.MINUS, await this.pricingService.quote(input.pricing))
  }

  public async grant(input: WalletCall & Partial<LedgerRef> & LedgerNote & { points: number }): Promise<void> {
    await this.apply(input, CREDIT_LOG_TYPE.PLUS, input.points)
  }

  public async refund(input: WalletCall & Pick<LedgerRef, 'refId'> & LedgerNote): Promise<void> {
    await this.transactionRunner.run(async () => {
      const charge = await this.creditLogService.findCharge(input.userId, input.refId)
      const points = charge ? charge.amount : 0
      await this.apply({ ...input, refType: CREDIT_LOG_REF_TYPE.REFUND }, CREDIT_LOG_TYPE.PLUS, points)
    })
  }

  private async apply(
    input: WalletCall & Partial<LedgerRef> & LedgerNote,
    kind: CreditLogKind,
    points: number
  ): Promise<void> {
    const delta = kind === CREDIT_LOG_TYPE.MINUS ? -points : points

    await this.transactionRunner.run(async () => {
      const { balance } = await this.accountService.adjustBalance(input.userId, delta)
      await this.creditLogService.create({
        userId: input.userId,
        type: kind,
        amount: points,
        description: input.description,
        descriptionKey: input.descriptionKey,
        descriptionMetadata: input.descriptionMetadata,
        refType: input.refType,
        refId: input.refId,
        balanceBefore: balance - delta,
        balanceAfter: balance
      })
    })
  }
}
