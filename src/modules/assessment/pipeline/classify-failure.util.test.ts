import { BrokenCircuitError, TaskCancelledError } from '~/core/resilience/resilience.client'
import { describe, expect, it } from 'vitest'
import { FAILURE_STAGE, SCORING_FAILURE, STAGE } from '../assessment.constants'
import { classifyFailure, EvaluatorValidationError, failureMessage } from './classify-failure.util'

const named = (name: string, extra: Record<string, unknown> = {}) => Object.assign(new Error('x'), { name }, extra)

describe('classifyFailure', () => {
  it.each([
    ['status 429', Object.assign(new Error('x'), { status: 429 }), SCORING_FAILURE.PROVIDER_RATE_LIMITED],
    ['status 401', Object.assign(new Error('x'), { status: 401 }), SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA],
    ['status 402', Object.assign(new Error('x'), { status: 402 }), SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA],
    ['status 403', Object.assign(new Error('x'), { status: 403 }), SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA],
    ['status 503', Object.assign(new Error('x'), { status: 503 }), SCORING_FAILURE.PROVIDER_UNAVAILABLE],
    ['status 400', Object.assign(new Error('x'), { status: 400 }), SCORING_FAILURE.PROVIDER_REJECTED],
    ['abort error', named('AbortError'), SCORING_FAILURE.PROVIDER_TIMEOUT],
    ['connection timeout', named('APIConnectionTimeoutError'), SCORING_FAILURE.PROVIDER_TIMEOUT],
    ['connection error', named('APIConnectionError'), SCORING_FAILURE.PROVIDER_UNAVAILABLE],
    ['ECONNRESET', Object.assign(new Error('x'), { code: 'ECONNRESET' }), SCORING_FAILURE.PROVIDER_UNAVAILABLE],
    ['ETIMEDOUT', Object.assign(new Error('x'), { code: 'ETIMEDOUT' }), SCORING_FAILURE.PROVIDER_TIMEOUT],
    ['message with timeout', new Error('Request timed out'), SCORING_FAILURE.PROVIDER_TIMEOUT],
    ['message with rate limit', new Error('Too many requests'), SCORING_FAILURE.PROVIDER_RATE_LIMITED],
    ['message with quota', new Error('Quota exceeded'), SCORING_FAILURE.PROVIDER_AUTH_OR_QUOTA],
    ['message with no speech', new Error('No speech recognized'), SCORING_FAILURE.PROVIDER_REJECTED],
    ['resilience timeout', new TaskCancelledError('Operation timed out'), SCORING_FAILURE.PROVIDER_TIMEOUT],
    ['open circuit', new BrokenCircuitError(), SCORING_FAILURE.PROVIDER_UNAVAILABLE],
    ['unknown error', new Error('boom'), SCORING_FAILURE.INTERNAL],
    ['non-error value', 'boom', SCORING_FAILURE.INTERNAL],
    ['null', null, SCORING_FAILURE.INTERNAL]
  ])('[AC16] %s at ASR becomes %s', (_label, error, code) => {
    expect(classifyFailure(error, STAGE.ASR)).toBe(code)
  })

  it('[AC16] an invalid judge answer is OUTPUT_INVALID only at JUDGE', () => {
    expect(classifyFailure(new EvaluatorValidationError(), STAGE.JUDGE)).toBe(SCORING_FAILURE.OUTPUT_INVALID)
  })

  it.each([STAGE.ASR, STAGE.AZURE, FAILURE_STAGE.SUBMIT])(
    '[AC16] a code that does not belong to %s falls back to INTERNAL',
    (stage) => {
      expect(classifyFailure(new EvaluatorValidationError(), stage)).toBe(SCORING_FAILURE.INTERNAL)
    }
  )

  it('[AC16] a provider code is not valid at SUBMIT', () => {
    const error = Object.assign(new Error('x'), { status: 503 })
    expect(classifyFailure(error, FAILURE_STAGE.SUBMIT)).toBe(SCORING_FAILURE.INTERNAL)
  })
})

describe('failureMessage', () => {
  it('[AC16] uses the error message, a string as is, and a fixed text otherwise', () => {
    expect(failureMessage(new Error('bad'))).toBe('bad')
    expect(failureMessage('plain')).toBe('plain')
    expect(failureMessage(42)).toBe('Unknown scoring error')
  })
})
