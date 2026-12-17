import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BrokenCircuitError, CIRCUIT_DEFAULTS } from '~/core/resilience/resilience.client'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'

const create = vi.hoisted(() => vi.fn())

vi.mock('groq-sdk', () => ({
  default: class {
    chat = { completions: { create } }
  }
}))

import { GroqLLMProvider } from './groq-llm.provider'

describe('GroqLLMProvider', () => {
  beforeEach(() => {
    create.mockReset()
  })

  it('[AC15] returns the message content of the completion', async () => {
    create.mockResolvedValue({ choices: [{ message: { content: '{"ok":true}' } }] })
    const provider = new GroqLLMProvider(new ResilienceRegistry())

    await expect(provider.complete('prompt')).resolves.toBe('{"ok":true}')
  })

  it('[AC15] fails fast once the circuit breaker is open', async () => {
    create.mockRejectedValue(Object.assign(new Error('down'), { status: 503 }))
    const provider = new GroqLLMProvider(new ResilienceRegistry())

    for (let i = 0; i < CIRCUIT_DEFAULTS.FAILURE_THRESHOLD; i++) {
      await expect(provider.complete('prompt')).rejects.toThrow('down')
    }
    await expect(provider.complete('prompt')).rejects.toBeInstanceOf(BrokenCircuitError)

    expect(create).toHaveBeenCalledTimes(CIRCUIT_DEFAULTS.FAILURE_THRESHOLD)
  })
})
