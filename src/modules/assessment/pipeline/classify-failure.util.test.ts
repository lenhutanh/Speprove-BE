import { BrokenCircuitError, TaskCancelledError } from '~/core/resilience/resilience.client'
import { describe, expect, it } from 'vitest'
import { FAILURE_STAGE, SCORING_FAILURE, STAGE } from '../assessment.constants'
import { classifyFailure, EvaluatorValidationError, failureMessage } from './classify-failure.util'

const named = (name: string, extra: Record<string, unknown> = {}) => Object.assign(new Error('x'), { name }, extra)

const fetchFailure = (cause: unknown) => {
  const error = new TypeError('fetch failed')
  Object.assign(error, { cause })
  return error
}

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
    [
      'fetch failed with ECONNREFUSED cause',
      fetchFailure(Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8000'), { code: 'ECONNREFUSED' })),
      SCORING_FAILURE.PROVIDER_UNAVAILABLE
    ],
    [
      'fetch failed with AggregateError ECONNREFUSED cause',
      fetchFailure(
        new AggregateError([
          Object.assign(new Error('connect ECONNREFUSED ::1:8000'), { code: 'ECONNREFUSED' }),
          Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:8000'), { code: 'ECONNREFUSED' })
        ])
      ),
      SCORING_FAILURE.PROVIDER_UNAVAILABLE
    ],
    [
      'fetch failed with UND_ERR_HEADERS_TIMEOUT cause',
      fetchFailure(Object.assign(new Error('Headers Timeout Error'), { code: 'UND_ERR_HEADERS_TIMEOUT' })),
      SCORING_FAILURE.PROVIDER_TIMEOUT
    ],
    [
      'fetch failed with UND_ERR_SOCKET cause',
      fetchFailure(Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' })),
      SCORING_FAILURE.PROVIDER_UNAVAILABLE
    ],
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

  it('classifies Node fetch ECONNREFUSED at FEATURES as PROVIDER_UNAVAILABLE', () => {
    const error = fetchFailure(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }))
    expect(classifyFailure(error, STAGE.FEATURES)).toBe(SCORING_FAILURE.PROVIDER_UNAVAILABLE)
  })

  it('guards against circular error causes without looping', () => {
    const error = new Error('boom')
    Object.assign(error, { cause: error })
    expect(classifyFailure(error, STAGE.FEATURES)).toBe(SCORING_FAILURE.INTERNAL)
  })

  it('[AC16] an invalid judge answer is OUTPUT_INVALID only at JUDGE', () => {
    expect(classifyFailure(new EvaluatorValidationError(), STAGE.JUDGE)).toBe(SCORING_FAILURE.OUTPUT_INVALID)
  })

  it.each([STAGE.ASR, STAGE.PRONUNCIATION, STAGE.FEATURES, FAILURE_STAGE.SUBMIT])(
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

  it('includes the underlying network error code for generic fetch failures', () => {
    const error = fetchFailure(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }))
    expect(failureMessage(error)).toBe('fetch failed (ECONNREFUSED)')
  })
})
