import { delay, inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AppError } from '~/core/errors/app.error'
import { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { AccountService } from '~/modules/account/account.service'
import { CREDIT_LOG_REF_TYPE, CREDIT_LOG_TYPE, CreditLogKind } from './credit-log.constants'
import { CreditLogService } from './credit-log.service'
import { LedgerNote, LedgerRef } from './credit-log.type'
import { PRICES, PricingAction } from './pricing.constants'

type WalletCall = { userId: string }

@singleton()
export class WalletService {
  constructor(
    // account and billing import each other until the signup gift moves to auth, so both ends are delayed
    @inject(delay(() => AccountService)) private readonly accountService: AccountService,
    private readonly creditLogService: CreditLogService,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public quote(action: PricingAction): number {
    const price = PRICES[action]
    if (price === undefined) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, `Unknown price action: ${action}`)
    }
    return price
  }

  public async charge(input: WalletCall & LedgerRef & LedgerNote & { action: PricingAction }): Promise<void> {
    await this.apply(input, CREDIT_LOG_TYPE.MINUS, this.quote(input.action))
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
