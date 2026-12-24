import { inject, singleton } from 'tsyringe'
import { TOKENS } from '~/core/di/di.constants'
import { logger } from '~/core/logging/logger'
import type { Entity } from '~/core/persistence/entity.util'
import type { ITransactionRunner } from '~/core/persistence/transaction-runner.service.interface'
import { FAILURE_STAGE, SCORING_FAILURE, type ScoringFailure } from '../assessment/public'
import { LEDGER_NOTE, WalletService } from '~/modules/billing/public'
import { ATTEMPT_STATUS } from './attempt/attempt.constants'
import type { AttemptType } from './attempt/attempt.model'
import type { IAttemptRepository } from './attempt/attempt.repository.interface'
import { isLevelTest, MOCK_TEST_STATUS } from './mock-test/mock-test.constants'
import type { MockTestType } from './mock-test/mock-test.model'
import type { IMockTestRepository } from './mock-test/mock-test.repository.interface'
import { Notifier } from './notifier.service'
import { ATTEMPT_TOKENS } from '~/modules/practice/attempt/attempt.constants'
import { MOCK_TEST_TOKENS } from '~/modules/practice/mock-test/mock-test.constants'

const STOPPED_FAILURE = (): ScoringFailure => ({
  stage: FAILURE_STAGE.SUBMIT,
  code: SCORING_FAILURE.INTERNAL,
  message: 'The mock test stopped because another answer failed',
  at: new Date()
})

@singleton()
export class RefundService {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    @inject(MOCK_TEST_TOKENS.IMockTestRepository) private readonly mockTestRepository: IMockTestRepository,
    private readonly walletService: WalletService,
    private readonly notifier: Notifier,
    @inject(TOKENS.ITransactionRunner) private readonly transactionRunner: ITransactionRunner
  ) {}

  public async failAttempt(attemptId: string, failure: ScoringFailure): Promise<Entity<AttemptType> | null> {
    const failed = await this.transactionRunner.run(async () => {
      const attempt = await this.attemptRepository.transition(
        attemptId,
        ATTEMPT_STATUS.FAILED,
        { $set: { failure, refundedAt: new Date() } },
        { mockTestId: null, refundedAt: null }
      )
      if (!attempt) return null

      await this.walletService.refund({
        userId: attempt.userId,
        refId: attempt.id,
        ...LEDGER_NOTE.practiceRefund(attempt.id, attempt.part)
      })
      return attempt
    })

    if (failed) {
      this.notifier.attempt(failed)
      await this.safeNotify(failed.id, () => this.notifier.refunded('attempt', failed.id, failed.userId))
    }
    return failed
  }

  public async failMockTestAttempt(attemptId: string, failure: ScoringFailure): Promise<Entity<MockTestType> | null> {
    const stopped = await this.transactionRunner.run(async () => {
      const attempt = await this.attemptRepository.transition(
        attemptId,
        ATTEMPT_STATUS.FAILED,
        { $set: { failure } },
        { mockTestId: { $ne: null } }
      )
      if (!attempt?.mockTestId) return null

      const mockTest = await this.mockTestRepository.findById(attempt.mockTestId)
      if (!mockTest) return null

      const isFree = isLevelTest(mockTest.type)
      const test = await this.mockTestRepository.transition(
        mockTest.id,
        MOCK_TEST_STATUS.FAILED,
        {
          ...(!isFree && { $set: { refundedAt: new Date() } }),
          $push: { failures: { attemptId: attempt.id, stage: failure.stage, code: failure.code } }
        },
        { refundedAt: null }
      )
      if (!test) return null

      await this.attemptRepository.updateMany(
        {
          mockTestId: test.id,
          status: { $in: [ATTEMPT_STATUS.PENDING, ATTEMPT_STATUS.SCORING] }
        },
        { $set: { status: ATTEMPT_STATUS.FAILED, failure: STOPPED_FAILURE() } }
      )
      if (!isFree) {
        await this.walletService.refund({
          userId: test.userId,
          refId: test.id,
          ...LEDGER_NOTE.mockRefund(test.id, test.type)
        })
      }
      return test
    })

    if (stopped) {
      this.notifier.mockTest(stopped)
      await this.safeNotify(stopped.id, () =>
        isLevelTest(stopped.type)
          ? this.notifier.levelTestFailed(stopped)
          : this.notifier.refunded('mock_test', stopped.id, stopped.userId)
      )
    }
    return stopped
  }

  private async safeNotify(refId: string, notify: () => Promise<void>): Promise<void> {
    try {
      await notify()
    } catch (error) {
      logger.warn(`[refund] notification failed for ${refId}`, error)
    }
  }
}
