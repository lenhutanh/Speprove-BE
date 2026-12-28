import { ENCOURAGEMENT, Encouragement, NEAR_MILESTONE } from '../learning-path.constants'
import type { PathState } from '../learning-path.type'

const ROUNDING = 1e-9

/** At most one line, about the score that the page shows or the end of the stage (AC55). */
export const encourage = ({ current, step }: PathState, score: number | null): Encouragement | null => {
  if (current && !current.isMaintenance && score !== null) {
    const missing = current.band - score
    if (missing > ROUNDING && missing <= NEAR_MILESTONE + ROUNDING) return ENCOURAGEMENT.NEAR_MILESTONE
  }
  return step && step.sessionsPlanned - step.sessionsDone === 1 ? ENCOURAGEMENT.LAST_SESSION : null
}
