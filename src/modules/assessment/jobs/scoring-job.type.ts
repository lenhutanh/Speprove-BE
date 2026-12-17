import type { AssessmentSubmitInput } from '../assessment.dto'

export type ScoringJobData = AssessmentSubmitInput & { runs: number }
