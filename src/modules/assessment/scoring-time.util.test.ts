import { describe, expect, it } from 'vitest'
import { SCORING_JOB_ATTEMPTS, STAGE, STAGE_MAX_TRIES } from './assessment.constants'
import { QUEUE_BACKOFF_BASE_MS, worstCaseScoringMs } from './scoring-time.util'

describe('worstCaseScoringMs', () => {
  it('[AC15] adds every stage try at the provider timeout and the queue backoff between job runs', () => {
    const stageCount = Object.values(STAGE).length
    const backoff = QUEUE_BACKOFF_BASE_MS * (2 ** (SCORING_JOB_ATTEMPTS - 1) - 1)

    expect(worstCaseScoringMs(60_000)).toBe(stageCount * STAGE_MAX_TRIES * 60_000 + backoff)
    expect(worstCaseScoringMs(1000)).toBe(stageCount * STAGE_MAX_TRIES * 1000 + backoff)
  })
})
