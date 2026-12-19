import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { SCORING_FAILURE, Stage, STAGE, STAGE_STATUS, StageStatus, ScoringFailureCode } from '../assessment.constants'
import type { SpeechFeaturesRecord } from '../features/speech-features.type'

const providerSchema = new mongoose.Schema(
  { provider: { type: String }, model: { type: String }, config: { type: String }, promptVersion: { type: String } },
  { _id: false }
)

const versionsSchema = new mongoose.Schema(
  {
    pipeline: { type: String },
    asr: { type: providerSchema, default: null },
    pronunciation: { type: providerSchema, default: null },
    features: { type: providerSchema, default: null },
    judge: { type: providerSchema, default: null }
  },
  { _id: false }
)

const stageRecordSchema = new mongoose.Schema(
  {
    name: { type: String, enum: Object.values(STAGE), required: true },
    status: { type: String, enum: Object.values(STAGE_STATUS), required: true, default: STAGE_STATUS.PENDING },
    startedAt: { type: Date },
    finishedAt: { type: Date },
    durationMs: { type: Number },
    tries: { type: Number, default: 0 },
    errorCode: { type: String, enum: Object.values(SCORING_FAILURE) }
  },
  { _id: false }
)

const asrSchema = new mongoose.Schema(
  {
    rawText: { type: String },
    cleanText: { type: String },
    scoringText: { type: String },
    provider: { type: String },
    model: { type: String },
    confidence: { type: Number },
    avgLogprob: { type: Number },
    maxCompressionRatio: { type: Number },
    durationSec: { type: Number }
  },
  { _id: false }
)

const issueSchema = new mongoose.Schema(
  {
    spanText: { type: String },
    suggestion: { type: String },
    reason: { type: String },
    severity: { type: String, enum: ['minor', 'major'] },
    startWordIndex: { type: Number },
    endWordIndex: { type: Number },
    alignmentStatus: { type: String, enum: ['aligned', 'unmatched', 'not_applicable'] },
    alignmentConfidence: { type: Number }
  },
  { _id: false }
)

const criterionSchema = new mongoose.Schema(
  {
    band: { type: Number, default: null },
    confidence: { type: Number },
    strengths: { type: [String], default: [] },
    limitations: { type: [String], default: [] },
    issues: { type: [issueSchema], default: undefined }
  },
  { _id: false }
)

const judgementSchema = new mongoose.Schema(
  {
    source: { type: String, enum: ['LLM'], required: true },
    overall: { type: Number, default: null },
    confidence: { type: Number },
    alignmentConfidence: { type: Number },
    warnings: { type: [String], default: [] },
    fluency: { type: criterionSchema, default: null },
    pronunciation: { type: criterionSchema, default: null },
    lexical: { type: criterionSchema, default: null },
    grammar: { type: criterionSchema, default: null }
  },
  { _id: false }
)

const attemptAnalysisSchema = createBaseSchema({
  attemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attempt', required: true, unique: true },
  runs: { type: Number, default: 0 },
  versions: { type: versionsSchema, default: {} },
  stages: { type: [stageRecordSchema], default: [] },
  asr: { type: asrSchema, default: null },
  features: { type: mongoose.Schema.Types.Mixed, default: {} },
  judgements: { type: [judgementSchema], default: [] }
})

export type StageRecord = {
  name: Stage
  status: StageStatus
  startedAt?: Date
  finishedAt?: Date
  durationMs?: number
  tries: number
  errorCode?: ScoringFailureCode
}

export type ProviderVersion = { provider?: string; model?: string; config?: string; promptVersion?: string }

export type AsrOutput = {
  rawText: string
  cleanText: string
  scoringText: string
  provider: string
  model: string
  confidence?: number
  avgLogprob?: number
  maxCompressionRatio?: number
  durationSec?: number
}

export type JudgementIssue = {
  spanText?: string
  suggestion?: string
  reason: string
  severity: 'minor' | 'major'
  startWordIndex?: number
  endWordIndex?: number
  alignmentStatus?: 'aligned' | 'unmatched' | 'not_applicable'
  alignmentConfidence?: number
}

export type JudgementCriterion = {
  band: number | null
  confidence?: number
  strengths?: string[] | null
  limitations?: string[] | null
  issues?: JudgementIssue[]
}

export type Judgement = {
  source: 'LLM'
  overall: number | null
  confidence?: number
  alignmentConfidence?: number
  warnings: string[]
  fluency?: JudgementCriterion | null
  pronunciation?: JudgementCriterion | null
  lexical?: JudgementCriterion | null
  grammar?: JudgementCriterion | null
}

export type AttemptAnalysisType = {
  _id: mongoose.Types.ObjectId
  attemptId: mongoose.Types.ObjectId
  runs: number
  versions: {
    pipeline?: string
    asr?: ProviderVersion | null
    pronunciation?: ProviderVersion | null
    features?: ProviderVersion | null
    judge?: ProviderVersion | null
  }
  stages: StageRecord[]
  asr?: AsrOutput | null
  features: SpeechFeaturesRecord | Record<string, unknown>
  judgements: Judgement[]
}

export const AttemptAnalysis =
  mongoose.models.AttemptAnalysis || mongoose.model<AttemptAnalysisType>('AttemptAnalysis', attemptAnalysisSchema)
