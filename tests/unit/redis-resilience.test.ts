import { describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { getRedisOptions } from '~/config/redis.config'
import { buildRedisKey } from '~/core/redis/redis-key.util'

describe('redis and queue resilience config', () => {
  it('uses fail-fast retries for client mode and null for worker mode', () => {
    const clientOpts = getRedisOptions('api')
    const workerOpts = getRedisOptions('worker:scoring', 'worker')

    expect(clientOpts.maxRetriesPerRequest).toBe(2)
    expect(workerOpts.maxRetriesPerRequest).toBeNull()
  })

  it('prefixes Redis keys with env.REDIS.KEY_PREFIX', () => {
    const key = buildRedisKey({ PREFIX: 'verify' }, 'user@example.com')
    expect(key).toBe(`${env.REDIS.KEY_PREFIX}:verify:user@example.com`)
  })
})
