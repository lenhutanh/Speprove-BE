import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { logger } from '~/core/logging/logger'
import { watchSlow } from '~/core/utils/slow-read.util'

const readTaking = (durationMs: number) => async () => {
  vi.spyOn(performance, 'now').mockReturnValue(durationMs)
  return 'result'
}

describe('watchSlow', () => {
  const warn = vi.spyOn(logger, 'warn').mockImplementation(() => logger)

  beforeEach(() => {
    warn.mockClear()
    vi.spyOn(performance, 'now').mockReturnValue(0)
  })
  afterEach(() => {
    vi.mocked(performance.now).mockRestore()
  })

  it('answers the result and stays silent within the limit', async () => {
    expect(await watchSlow('payment', 30, readTaking(1000))).toBe('result')
    expect(await watchSlow('payment', 90, readTaking(2000))).toBe('result')
    expect(warn).not.toHaveBeenCalled()
  })

  it('warns with the name, the days and the time above the limit', async () => {
    expect(await watchSlow('payment', 30, readTaking(1001))).toBe('result')
    expect(warn).toHaveBeenCalledWith('[Stats] slow read', { name: 'payment', days: 30, durationMs: 1001 })
  })
})
