import {
  BrokenCircuitError,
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

export { BrokenCircuitError, TaskCancelledError }

export interface ResilienceClientOptions {
  serviceName: string
  timeoutMs: number
  failureThreshold?: number
  halfOpenAfterMs?: number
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

    this.policy = wrap(breaker, timeout(options.timeoutMs, TimeoutStrategy.Aggressive))
  }

  public async execute<T>(fn: (context: { signal: AbortSignal }) => Promise<T>): Promise<T> {
    return await this.policy.execute(fn)
  }
}
