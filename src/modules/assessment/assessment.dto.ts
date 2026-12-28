import type { FailureStage, Stage, StageStatus, ScoringFailureCode } from './assessment.constants'
import type { Evaluation } from './analysis/evaluation.types'
import type { FluencyMetrics } from './features/fluency-metrics.util'

export type StageView = { name: Stage; status: StageStatus }

export type ScoringFailure = { stage: FailureStage; code: ScoringFailureCode; message: string; at: Date }

export type AttemptResultSummary = {
  overall: number | null
  fluency: number | null
  pronunciation: number | null
  lexical: number | null
  grammar: number | null
  confidence: number | null
  estimated: boolean
  scoringVersion: string
  transcriptPreview: string
  durationSec: number | null
}

export type AssessmentSubmitInput = {
  attemptId: string
  audioFileId: string
  questionContent: string
  part: number
}

export type PhonemeResultDto = { phoneme?: string; expectedIpa?: string; spokenIpa?: string; accuracyScore?: number }

export type WordResultDto = {
  wordIndex: number
  word: string
  accuracyScore?: number
  errorType?: string
  startTime?: number
  endTime?: number
  punctuationAfter?: string
  expectedIpa?: string
  spokenIpa?: string
  phonemes?: PhonemeResultDto[]
}

export type PronunciationScoresDto = {
  pronScore?: number
  accuracyScore?: number
  fluencyScore?: number
  completenessScore?: number
  prosodyScore?: number
}

export type AssessmentResultDto = {
  transcript?: string
  evaluation?: Evaluation
  fluencyMetrics?: Partial<FluencyMetrics>
  pronunciationScores?: PronunciationScoresDto
  wordAssessments?: WordResultDto[]
  stages: StageView[]
}

export interface AssessmentListener {
  isActive(attemptId: string): Promise<boolean>
  onStageChanged(event: { attemptId: string; stages: StageView[] }): Promise<void>
  onCompleted(event: { attemptId: string; result: AttemptResultSummary }): Promise<void>
  onFailed(event: { attemptId: string; failure: ScoringFailure }): Promise<void>
}

export type AnswerLimitations = Record<'fluency' | 'pronunciation' | 'lexical' | 'grammar', string | null>
