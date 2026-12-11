import { describe, expect, it, vi } from 'vitest'
import { isPermanentProviderError } from '~/core/resilience/provider-error.util'
import { BrokenCircuitError, TaskCancelledError } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'

const client = (options: { timeoutMs?: number; failureThreshold?: number; halfOpenAfterMs?: number } = {}) =>
  new ResilienceRegistry().getOrCreate('provider', { timeoutMs: 500, ...options })

const failure = (statusCode: number) => Object.assign(new Error(`status ${statusCode}`), { statusCode })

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
    [new Error('ECONNRESET'), false]
  ])('[AC6] %o is permanent: %s', (error, permanent) => {
    expect(isPermanentProviderError(error)).toBe(permanent)
  })
})

describe('resilience client', () => {
  it('[AC6] aborts a call that exceeds the timeout', async () => {
    let signal: AbortSignal | undefined

    const call = client({ timeoutMs: 20 }).execute((context) => {
      signal = context.signal
      return new Promise(() => undefined)
    })

    await expect(call).rejects.toBeInstanceOf(TaskCancelledError)
    expect(signal?.aborted).toBe(true)
  })

  it('[AC6] opens after consecutive temporary failures and closes after a successful probe', async () => {
    const policy = client({ failureThreshold: 2, halfOpenAfterMs: 30 })
    const call = vi.fn().mockRejectedValue(failure(503))

    await expect(policy.execute(call)).rejects.toThrow('status 503')
    await expect(policy.execute(call)).rejects.toThrow('status 503')
    await expect(policy.execute(call)).rejects.toBeInstanceOf(BrokenCircuitError)
    expect(call).toHaveBeenCalledTimes(2)

    await new Promise((resolve) => setTimeout(resolve, 40))
    call.mockResolvedValue('ok')
    await expect(policy.execute(call)).resolves.toBe('ok')
  })

  it('[AC6] stays closed on permanent errors', async () => {
    const policy = client({ failureThreshold: 1 })
    const call = vi.fn().mockRejectedValue(failure(400))

    await expect(policy.execute(call)).rejects.toThrow('status 400')
    await expect(policy.execute(call)).rejects.toThrow('status 400')
    expect(call).toHaveBeenCalledTimes(2)
  })

  it('[AC6] keeps one circuit per provider name', () => {
    const registry = new ResilienceRegistry()
    const first = registry.getOrCreate('brevo', { timeoutMs: 500 })

    expect(registry.getOrCreate('brevo', { timeoutMs: 500 })).toBe(first)
    expect(registry.getOrCreate('fcm', { timeoutMs: 500 })).not.toBe(first)
  })
})
