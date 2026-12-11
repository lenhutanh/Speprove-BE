import { describe, expect, it } from 'vitest'
import { ResilienceRegistry } from '~/core/resilience/resilience.registry'

describe('resilience registry', () => {
  it('[AC6] keeps one circuit per provider name', () => {
    const registry = new ResilienceRegistry()
    const first = registry.getOrCreate('brevo', { timeoutMs: 500 })

    expect(registry.getOrCreate('brevo', { timeoutMs: 500 })).toBe(first)
    expect(registry.getOrCreate('fcm', { timeoutMs: 500 })).not.toBe(first)
  })
})
