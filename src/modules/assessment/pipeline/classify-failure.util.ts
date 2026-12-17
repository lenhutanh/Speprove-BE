import { BrokenCircuitError, TaskCancelledError } from '~/core/resilience/resilience.client'
import type { ScoringFailure } from '../assessment.dto'
import { FAILURE_CODE_STAGES, FailureStage, SCORING_FAILURE, ScoringFailureCode } from '../assessment.constants'

export class StageRetryError extends Error {
  constructor(public readonly failure: ScoringFailure) {
    super(failure.message ?? failure.code)
    this.name = 'StageRetryError'
  }
}

export class EvaluatorValidationError extends Error {
  constructor(message = 'LLM evaluator output failed backend validation') {
    super(message)
    this.name = 'EvaluatorValidationError'
  }
}

type ErrorShape = { name?: unknown; status?: unknown; code?: unknown; message?: unknown }

const asShape = (error: unknown): ErrorShape => (typeof error === 'object' && error !== null ? error : {})

const TIMEOUT_NAMES = ['APIConnectionTimeoutError', 'AbortError', 'TimeoutError']
const NETWORK_CODES = ['ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN', 'EPIPE']

const byStatus = (status: number): ScoringFailureCode | null => {
  if (status === 429) return SCORING_FAILURE.PROVIDER_RATE_LIMITED
  if (status === 401 || status === 402 || status === 403) return SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA
  if (status >= 500) return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  if (status >= 400) return SCORING_FAILURE.PROVIDER_REJECTED
  return null
}

const byMessage = (message: string): ScoringFailureCode | null => {
  const text = message.toLowerCase()
  if (/timed? ?out|timeout/.test(text)) return SCORING_FAILURE.PROVIDER_TIMEOUT
  if (/\b429\b|too many requests|rate limit/.test(text)) return SCORING_FAILURE.PROVIDER_RATE_LIMITED
  if (/\b40[123]\b|authentication|unauthori[sz]ed|forbidden|quota/.test(text)) {
    return SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA
  }
  if (/no speech recognized|unsupported|cannot decode|invalid audio/.test(text)) {
    return SCORING_FAILURE.PROVIDER_REJECTED
  }
  if (/\b5\d\d\b|service unavailable|connection|network|websocket/.test(text)) {
    return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  }
  return null
}

const rawCode = (error: unknown): ScoringFailureCode => {
  const shape = asShape(error)
  const name = typeof shape.name === 'string' ? shape.name : ''
  const message = typeof shape.message === 'string' ? shape.message : ''

  if (error instanceof TaskCancelledError) return SCORING_FAILURE.PROVIDER_TIMEOUT
  if (error instanceof BrokenCircuitError) return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  if (name === 'EvaluatorValidationError') return SCORING_FAILURE.OUTPUT_INVALID
  if (TIMEOUT_NAMES.includes(name)) return SCORING_FAILURE.PROVIDER_TIMEOUT
  if (typeof shape.status === 'number') {
    const code = byStatus(shape.status)
    if (code) return code
  }
  if (name === 'APIConnectionError') return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  if (typeof shape.code === 'string' && NETWORK_CODES.includes(shape.code)) {
    return shape.code === 'ETIMEDOUT' ? SCORING_FAILURE.PROVIDER_TIMEOUT : SCORING_FAILURE.PROVIDER_UNAVAILABLE
  }
  if (name === 'AppError') return SCORING_FAILURE.INTERNAL
  return byMessage(message) ?? SCORING_FAILURE.INTERNAL
}

export const classifyFailure = (error: unknown, stage: FailureStage): ScoringFailureCode => {
  const code = rawCode(error)
  return FAILURE_CODE_STAGES[code].includes(stage) ? code : SCORING_FAILURE.INTERNAL
}

export const failureMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  return 'Unknown scoring error'
}
