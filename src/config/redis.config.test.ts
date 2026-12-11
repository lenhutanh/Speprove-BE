import { describe, expect, it } from 'vitest'
import { getRedisOptions } from '~/config/redis.config'

describe('redis options', () => {
  it('uses fail-fast retries for client mode and null for worker mode', () => {
    const clientOpts = getRedisOptions('api')
    const workerOpts = getRedisOptions('worker:scoring', 'worker')

    expect(clientOpts.maxRetriesPerRequest).toBe(2)
    expect(workerOpts.maxRetriesPerRequest).toBeNull()
  })
})
