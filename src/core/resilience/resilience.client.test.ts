import { describe, expect, it, vi } from 'vitest'
import { BrokenCircuitError, TaskCancelledError } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'

const client = (options: { timeoutMs?: number; failureThreshold?: number; halfOpenAfterMs?: number } = {}) =>
  new ResilienceRegistry().getOrCreate('provider', { timeoutMs: 500, ...options })

const failure = (statusCode: number) => Object.assign(new Error(`status ${statusCode}`), { statusCode })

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
})
