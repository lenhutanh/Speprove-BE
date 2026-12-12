import { describe, expect, it, vi } from 'vitest'
import { BrokenCircuitError, BulkheadRejectedError, TaskCancelledError } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'

const client = (
  options: {
    timeoutMs?: number
    failureThreshold?: number
    halfOpenAfterMs?: number
    bulkhead?: { limit: number; queue: number }
  } = {}
) => new ResilienceRegistry().getOrCreate('provider', { timeoutMs: 500, ...options })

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

  it('runs at most the bulkhead limit at once, queues the next calls and rejects past the queue', async () => {
    const policy = client({ timeoutMs: 1_000, bulkhead: { limit: 1, queue: 1 } })
    let running = 0
    let peak = 0
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const call = async () => {
      running += 1
      peak = Math.max(peak, running)
      await gate
      running -= 1
      return 'ok'
    }

    const first = policy.execute(call)
    const queued = policy.execute(call)
    await expect(policy.execute(call)).rejects.toBeInstanceOf(BulkheadRejectedError)

    release()
    await expect(Promise.all([first, queued])).resolves.toEqual(['ok', 'ok'])
    expect(peak).toBe(1)
  })

  it('does not count time spent in the bulkhead queue against the timeout', async () => {
    const policy = client({ timeoutMs: 30, bulkhead: { limit: 1, queue: 1 } })
    const slow = () => new Promise((resolve) => setTimeout(() => resolve('slow'), 20))

    await expect(Promise.all([policy.execute(slow), policy.execute(slow)])).resolves.toEqual(['slow', 'slow'])
  })
})
