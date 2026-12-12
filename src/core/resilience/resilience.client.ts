import {
  BrokenCircuitError,
  bulkhead,
  BulkheadRejectedError,
  circuitBreaker,
  ConsecutiveBreaker,
  handleWhen,
  IPolicy,
  TaskCancelledError,
  timeout,
  TimeoutStrategy,
  wrap
} from 'cockatiel'
import { logger } from '~/core/logging/logger'
import { isTransientProviderError } from './provider-error.util'

export { BrokenCircuitError, BulkheadRejectedError, TaskCancelledError }

export interface ResilienceClientOptions {
  serviceName: string
  timeoutMs: number
  failureThreshold?: number
  halfOpenAfterMs?: number
  bulkhead?: { limit: number; queue: number }
}

export const CIRCUIT_DEFAULTS = {
  FAILURE_THRESHOLD: 5,
  HALF_OPEN_AFTER_MS: 30_000
} as const

export class ResilienceClient {
  private readonly policy: IPolicy

  constructor(options: ResilienceClientOptions) {
    const { serviceName } = options
    const failureThreshold = options.failureThreshold ?? CIRCUIT_DEFAULTS.FAILURE_THRESHOLD
    const halfOpenAfterMs = options.halfOpenAfterMs ?? CIRCUIT_DEFAULTS.HALF_OPEN_AFTER_MS

    const transientHandler = handleWhen(isTransientProviderError)
    const breaker = circuitBreaker(transientHandler, {
      halfOpenAfter: halfOpenAfterMs,
      breaker: new ConsecutiveBreaker(failureThreshold)
    })

    breaker.onBreak(() => {
      logger.warn(`[Resilience:${serviceName}] Circuit breaker OPENED (${halfOpenAfterMs}ms cooldown)`)
    })
    breaker.onHalfOpen(() => {
      logger.info(`[Resilience:${serviceName}] Circuit breaker HALF_OPEN (probing)`)
    })
    breaker.onReset(() => {
      logger.info(`[Resilience:${serviceName}] Circuit breaker CLOSED`)
    })

    const guarded = wrap(breaker, timeout(options.timeoutMs, TimeoutStrategy.Aggressive))
    // Outermost, so time spent queued counts against neither the timeout nor the breaker
    this.policy = options.bulkhead ? wrap(bulkhead(options.bulkhead.limit, options.bulkhead.queue), guarded) : guarded
  }

  public async execute<T>(fn: (context: { signal: AbortSignal }) => Promise<T>): Promise<T> {
    return await this.policy.execute(fn)
  }
}
