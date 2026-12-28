import { inject, singleton } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import type { AssessmentListener, AttemptResultSummary, ScoringFailure, StageView } from '../assessment/public'
import { ATTEMPT_STATUS } from './attempt/attempt.constants'
import type { IAttemptRepository } from './attempt/attempt.repository.interface'
import { MockTestService } from './mock-test/mock-test.service'
import { Notifier } from './notifier.service'
import { RefundService } from './refund.service'
import { ATTEMPT_TOKENS } from '~/modules/practice/attempt/attempt.constants'

@singleton()
export class PracticeListener implements AssessmentListener {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    private readonly mockTestService: MockTestService,
    private readonly refundService: RefundService,
    private readonly notifier: Notifier
  ) {}

  public async isActive(attemptId: string): Promise<boolean> {
    const attempt = await this.attemptRepository.findById(attemptId)
    return !!attempt && (attempt.status === ATTEMPT_STATUS.PENDING || attempt.status === ATTEMPT_STATUS.SCORING)
  }

  public async onStageChanged(event: { attemptId: string; stages: StageView[] }): Promise<void> {
    const started = await this.attemptRepository.transition(event.attemptId, ATTEMPT_STATUS.SCORING)
    const attempt = started ?? (await this.attemptRepository.findById(event.attemptId))
    if (!attempt || attempt.mockTestId) return
    this.notifier.attempt(attempt, event.stages)
  }

  public async onCompleted(event: { attemptId: string; result: AttemptResultSummary }): Promise<void> {
    const { durationSec, ...summary } = event.result
    const attempt = await this.attemptRepository.transition(event.attemptId, ATTEMPT_STATUS.DONE, {
      $set: { summary, ...(durationSec != null ? { duration: durationSec } : {}) },
      $unset: { failure: 1 }
    })
    if (!attempt) {
      logger.warn(`[practice] attempt ${event.attemptId} finished but is no longer SCORING`)
      return
    }

    if (attempt.mockTestId) await this.mockTestService.refreshStatus(attempt.mockTestId)
    else this.notifier.attempt(attempt)
  }

  public async onFailed(event: { attemptId: string; failure: ScoringFailure }): Promise<void> {
    const attempt = await this.attemptRepository.findById(event.attemptId)
    if (!attempt) return

    const settled = attempt.mockTestId
      ? await this.failMockTestAnswer(attempt.mockTestId, event)
      : await this.refundService.failAttempt(event.attemptId, event.failure)
    if (!settled) {
      logger.warn(`[practice] attempt ${event.attemptId} failed but nothing was changed (already settled)`)
    }
  }

  private async failMockTestAnswer(mockTestId: string, event: { attemptId: string; failure: ScoringFailure }) {
    const test = await this.refundService.failMockTestAttempt(event.attemptId, event.failure)
    // Also when the attempt was settled before: the server may have stopped between the two steps
    await this.mockTestService.refreshStatus(mockTestId)
    return test
  }
}
