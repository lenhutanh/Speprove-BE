import { logger } from '~/core/logging/logger'
import { StatsDays } from './period.util'

const LIMIT_MS: Record<StatsDays, number> = { 7: 1000, 30: 1000, 90: 2000 }

export const watchSlow = async <T>(name: string, days: StatsDays, read: () => Promise<T>): Promise<T> => {
  const startedAt = performance.now()
  const result = await read()
  const durationMs = Math.round(performance.now() - startedAt)
  if (durationMs > LIMIT_MS[days]) logger.warn('[Stats] slow read', { name, days, durationMs })
  return result
}
