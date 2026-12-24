import { describe, expect, it } from 'vitest'
import { isPermanentProviderError } from '~/core/resilience/provider-error.util'

describe('provider error classification', () => {
  it.each([
    [{ statusCode: 400 }, true],
    [{ response: { status: 404 } }, true],
    [{ httpResponse: { status: 401 } }, true],
    [{ statusCode: 408 }, false],
    [{ statusCode: 429 }, false],
    [{ httpResponse: { status: 503 } }, false],
    [{ $metadata: { httpStatusCode: 403 } }, true],
    [{ $metadata: { httpStatusCode: 503 } }, false],
    [{ code: 'EAUTH', responseCode: 535 }, true],
    [{ code: 'EENVELOPE', responseCode: 451 }, false],
    [{ code: 'ETIMEDOUT' }, false],
    [new Error('ECONNRESET'), false]
  ])('[AC6] %o is permanent: %s', (error, permanent) => {
    expect(isPermanentProviderError(error)).toBe(permanent)
  })
})
