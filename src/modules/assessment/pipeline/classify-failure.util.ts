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

type ErrorShape = {
  name?: unknown
  status?: unknown
  code?: unknown
  message?: unknown
  cause?: unknown
  errors?: unknown
}

const MAX_CAUSE_DEPTH = 4

const asShape = (error: unknown): ErrorShape => (typeof error === 'object' && error !== null ? error : {})

const TIMEOUT_NAMES = ['APIConnectionTimeoutError', 'AbortError', 'TimeoutError']
const TIMEOUT_CODES = ['ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_BODY_TIMEOUT']
const UNAVAILABLE_CODES = [
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'UND_ERR_SOCKET',
  'UND_ERR_CLOSED'
]

const collectErrorChain = (root: unknown): ErrorShape[] => {
  const result: ErrorShape[] = []
  const seen = new WeakSet<object>()
  const queue: Array<{ value: unknown; depth: number }> = [{ value: root, depth: 0 }]

  while (queue.length > 0) {
    const current = queue.shift()!
    if (typeof current.value !== 'object' || current.value === null) continue
    if (seen.has(current.value)) continue
    seen.add(current.value)

    const shape = current.value as ErrorShape
    result.push(shape)

    if (current.depth >= MAX_CAUSE_DEPTH) continue
    if (shape.cause !== undefined) {
      queue.push({ value: shape.cause, depth: current.depth + 1 })
    }
    if (Array.isArray(shape.errors)) {
      for (const nested of shape.errors) {
        queue.push({ value: nested, depth: current.depth + 1 })
      }
    }
  }

  return result
}

const byStatus = (status: number): ScoringFailureCode | null => {
  if (status === 429) return SCORING_FAILURE.PROVIDER_RATE_LIMITED
  if (status === 401 || status === 402 || status === 403) return SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA
  if (status >= 500) return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  if (status >= 400) return SCORING_FAILURE.PROVIDER_REJECTED
  return null
}

const byCode = (code: string): ScoringFailureCode | null => {
  if (TIMEOUT_CODES.includes(code)) return SCORING_FAILURE.PROVIDER_TIMEOUT
  if (UNAVAILABLE_CODES.includes(code)) return SCORING_FAILURE.PROVIDER_UNAVAILABLE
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
  if (/\b5\d\d\b|service unavailable|connection|network|websocket|fetch failed/.test(text)) {
    return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  }
  return null
}

const classifyShape = (shape: ErrorShape): ScoringFailureCode | null => {
  const name = typeof shape.name === 'string' ? shape.name : ''

  if (name === 'EvaluatorValidationError') return SCORING_FAILURE.OUTPUT_INVALID
  if (TIMEOUT_NAMES.includes(name)) return SCORING_FAILURE.PROVIDER_TIMEOUT
  if (typeof shape.status === 'number') {
    const code = byStatus(shape.status)
    if (code) return code
  }
  if (name === 'APIConnectionError') return SCORING_FAILURE.PROVIDER_UNAVAILABLE
  if (typeof shape.code === 'string') {
    const code = byCode(shape.code)
    if (code) return code
  }
  return null
}

const rawCode = (error: unknown): ScoringFailureCode => {
  if (error instanceof TaskCancelledError) return SCORING_FAILURE.PROVIDER_TIMEOUT
  if (error instanceof BrokenCircuitError) return SCORING_FAILURE.PROVIDER_UNAVAILABLE

  const chain = collectErrorChain(error)
  for (const shape of chain) {
    const matched = classifyShape(shape)
    if (matched) return matched
  }

  const root = asShape(error)
  if (root.name === 'AppError') return SCORING_FAILURE.INTERNAL

  for (const shape of chain) {
    if (typeof shape.message === 'string') {
      const matched = byMessage(shape.message)
      if (matched) return matched
    }
  }

  return SCORING_FAILURE.INTERNAL
}

export const classifyFailure = (error: unknown, stage: FailureStage): ScoringFailureCode => {
  const code = rawCode(error)
  return FAILURE_CODE_STAGES[code].includes(stage) ? code : SCORING_FAILURE.INTERNAL
}

export const failureMessage = (error: unknown): string => {
  if (error instanceof Error) {
    if (error.message.toLowerCase() === 'fetch failed') {
      const causeCode = collectErrorChain(error)
        .slice(1)
        .map((shape) => (typeof shape.code === 'string' ? shape.code : null))
        .find((code): code is string => code !== null)
      if (causeCode) return `${error.message} (${causeCode})`
    }
    return error.message
  }
  if (typeof error === 'string') return error
  return 'Unknown scoring error'
}
