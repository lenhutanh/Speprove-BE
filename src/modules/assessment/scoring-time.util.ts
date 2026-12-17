import { SCORING_JOB_ATTEMPTS, STAGE, STAGE_MAX_TRIES } from './assessment.constants'

export const QUEUE_BACKOFF_BASE_MS = 2000

export const worstCaseScoringMs = (providerTimeoutMs: number): number => {
  const providerTime = Object.values(STAGE).length * STAGE_MAX_TRIES * providerTimeoutMs
  const backoffTime = QUEUE_BACKOFF_BASE_MS * (2 ** (SCORING_JOB_ATTEMPTS - 1) - 1)
  return providerTime + backoffTime
}
