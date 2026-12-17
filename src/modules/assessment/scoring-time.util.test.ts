import { describe, expect, it } from 'vitest'
import { SCORING_JOB_ATTEMPTS } from './assessment.constants'
import { QUEUE_BACKOFF_BASE_MS, worstCaseScoringMs } from './scoring-time.util'

describe('worstCaseScoringMs', () => {
  it('[AC15] adds every stage try at the provider timeout and the queue backoff between job runs', () => {
    const backoff = QUEUE_BACKOFF_BASE_MS * (2 ** (SCORING_JOB_ATTEMPTS - 1) - 1)

    expect(worstCaseScoringMs(60_000)).toBe(3 * 2 * 60_000 + backoff)
    expect(worstCaseScoringMs(1000)).toBe(3 * 2 * 1000 + backoff)
  })
})
