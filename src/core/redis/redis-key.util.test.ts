import { describe, expect, it } from 'vitest'
import { env } from '~/config/env.config'
import { buildRedisKey } from '~/core/redis/redis-key.util'

describe('buildRedisKey', () => {
  it('prefixes Redis keys with env.REDIS.KEY_PREFIX', () => {
    const key = buildRedisKey({ PREFIX: 'verify' }, 'user@example.com')
    expect(key).toBe(`${env.REDIS.KEY_PREFIX}:verify:user@example.com`)
  })
})
