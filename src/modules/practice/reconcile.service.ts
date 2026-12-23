import { inject, singleton } from 'tsyringe'
import { env } from '~/config/env.config'
import { logger } from '~/core/logging/logger'
import { AssessmentService, FAILURE_STAGE, SCORING_FAILURE, STAGE_STATUS } from '../assessment/public'
import { ATTEMPT_STATUS } from './attempt/attempt.constants'
import type { AttemptType } from './attempt/attempt.model'
import type { IAttemptRepository } from './attempt/attempt.repository.interface'
import { AttemptService } from './attempt/attempt.service'
import { PracticeListener } from './practice-listener.service'
import type { Entity } from '~/core/persistence/entity.util'
import { ATTEMPT_TOKENS } from '~/modules/practice/attempt/attempt.constants'

const ago = (ms: number) => new Date(Date.now() - ms)

@singleton()
export class ReconcileService {
  constructor(
    @inject(ATTEMPT_TOKENS.IAttemptRepository) private readonly attemptRepository: IAttemptRepository,
    private readonly attemptService: AttemptService,
    private readonly assessmentService: AssessmentService,
    private readonly listener: PracticeListener
  ) {}

  public async run(): Promise<void> {
    await this.requeueLostJobs()
    await this.failStuckAttempts()
  }

  private async requeueLostJobs(): Promise<void> {
    const lost = await this.attemptRepository.findMany(
      { status: ATTEMPT_STATUS.PENDING, updatedAt: { $lt: ago(env.RECONCILE.PENDING_AFTER_MS) } },
      { sort: { updatedAt: 1 }, limit: env.RECONCILE.PAGE_SIZE }
    )

    for (const attempt of lost) {
      try {
        if (attempt.reconcileTries + 1 >= env.RECONCILE.MAX_TRIES) await this.giveUp(attempt)
        else {
          await this.attemptRepository.updateById(attempt.id, { $inc: { reconcileTries: 1 } })
          await this.attemptService.enqueue(attempt)
        }
      } catch (error) {
        logger.error(`[reconcile] lost attempt ${attempt.id}`, error)
      }
    }
  }

  private async giveUp(attempt: Entity<AttemptType>): Promise<void> {
    await this.listener.onFailed({
      attemptId: attempt.id,
      failure: {
        stage: FAILURE_STAGE.SUBMIT,
        code: SCORING_FAILURE.JOB_LOST,
        message: 'The scoring job was never picked up',
        at: new Date()
      }
    })
  }

  private async failStuckAttempts(): Promise<void> {
    const stuck = await this.attemptRepository.findMany(
      { status: ATTEMPT_STATUS.SCORING, updatedAt: { $lt: ago(env.RECONCILE.SCORING_AFTER_MS) } },
      { sort: { updatedAt: 1 }, limit: env.RECONCILE.PAGE_SIZE }
    )

    for (const attempt of stuck) {
      try {
        const result = await this.assessmentService.getResult(attempt.id)
        const running = result?.stages.find((stage) => stage.status === STAGE_STATUS.RUNNING)
        const pending = result?.stages.find((stage) => stage.status === STAGE_STATUS.PENDING)
        await this.listener.onFailed({
          attemptId: attempt.id,
          failure: {
            stage: (running ?? pending)?.name ?? FAILURE_STAGE.SUBMIT,
            code: SCORING_FAILURE.STAGE_TIMEOUT,
            message: 'Scoring did not finish in time',
            at: new Date()
          }
        })
      } catch (error) {
        logger.error(`[reconcile] stuck attempt ${attempt.id}`, error)
      }
    }
  }
}
