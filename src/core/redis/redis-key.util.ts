import { env } from '~/config/env.config'

export type RedisKeyConfig = { PREFIX: string }

export function buildRedisKey(config: RedisKeyConfig, suffix: string): string {
  return `${env.REDIS.KEY_PREFIX}:${config.PREFIX}:${suffix}`
}
