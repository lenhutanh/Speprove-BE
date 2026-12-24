import type { FluencyMetrics } from '../features/fluency-metrics.util'
import type {
  JudgementDeliveryScores,
  JudgementPronunciationVerification,
  JudgeTokenUsage
} from './attempt-analysis.model'

export type AnalysisToken = {
  index: number
  text: string
  normalizedText?: string
  startTime?: number
  endTime?: number
}

export type AssessmentWord = {
  wordIndex: number
  word: string
  punctuationAfter?: string
  offset?: number
  duration?: number
}

export type AssessmentIssue = {
  spanText?: string
  suggestion?: string
  reason: string
  severity: 'minor' | 'major'
  startWordIndex?: number
  endWordIndex?: number
  alignmentStatus?: 'aligned' | 'unmatched' | 'not_applicable'
  alignmentConfidence?: number
}

export type SimpleCriterionEvaluation = {
  band: number | null
  strengths?: string[] | null
  limitations?: string[] | null
  confidence?: number
}

export type IssueCriterionEvaluation = {
  band: number | null
  issues: AssessmentIssue[]
  strengths?: string[] | null
  limitations?: string[] | null
  confidence?: number
}

export type Evaluation = {
  fluency?: SimpleCriterionEvaluation | null
  pronunciation?: (SimpleCriterionEvaluation & { issues?: AssessmentIssue[] }) | null
  lexical?: IssueCriterionEvaluation | null
  grammar?: IssueCriterionEvaluation | null
  overall?: number | null
  confidence?: number
  alignmentConfidence?: number
  estimated?: boolean
  deliveryScores?: JudgementDeliveryScores
  pronunciationVerifications?: JudgementPronunciationVerification[]
  tokenUsage?: JudgeTokenUsage
}

export type PronunciationCandidates = {
  scores?: {
    pronScore?: number
    accuracyScore?: number
    fluencyScore?: number
    completenessScore?: number
    prosodyScore?: number
  }
}

export type SpeechAnalysis = {
  fluencyMetrics?: Partial<FluencyMetrics>
  pronunciationCandidates?: PronunciationCandidates & Record<string, unknown>
}
