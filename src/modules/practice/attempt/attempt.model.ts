import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { FAILURE_STAGE, SCORING_FAILURE } from '../../assessment/public'
import { PART2_CATEGORY, QUESTION_LIMITS, TOPIC_LIMITS } from '../../content/public'
import { ATTEMPT_KIND, ATTEMPT_STATUS, AttemptKind, AttemptStatus, IDEMPOTENCY_KEY_MAX } from './attempt.constants'

export const QUESTION_SNAPSHOT_LIMITS = {
  CONTENT_MAX: QUESTION_LIMITS.CONTENT_MAX,
  NAME_MAX: TOPIC_LIMITS.NAME_MAX,
  BULLET_MAX: QUESTION_LIMITS.BULLET_MAX,
  BULLETS_MAX: QUESTION_LIMITS.BULLETS_MAX
} as const

export const questionSnapshotSchema = new mongoose.Schema(
  {
    content: { type: String, required: true, minlength: 1, maxlength: QUESTION_SNAPSHOT_LIMITS.CONTENT_MAX },
    part: { type: Number, enum: [1, 2, 3], required: true },
    topicId: { type: mongoose.Schema.Types.ObjectId, default: null },
    topicName: { type: String, maxlength: QUESTION_SNAPSHOT_LIMITS.NAME_MAX, default: null },
    category: { type: String, enum: Object.values(PART2_CATEGORY), default: null },
    bulletPoints: {
      type: [{ type: String, minlength: QUESTION_LIMITS.BULLET_MIN, maxlength: QUESTION_SNAPSHOT_LIMITS.BULLET_MAX }],
      default: [],
      validate: (value: string[]) => value.length <= QUESTION_SNAPSHOT_LIMITS.BULLETS_MAX
    },
    parentId: { type: mongoose.Schema.Types.ObjectId, default: null },
    parentContent: { type: String, maxlength: QUESTION_SNAPSHOT_LIMITS.CONTENT_MAX, default: null }
  },
  { _id: false }
)

const summarySchema = new mongoose.Schema(
  {
    overall: { type: Number, default: null },
    fluency: { type: Number, default: null },
    pronunciation: { type: Number, default: null },
    lexical: { type: Number, default: null },
    grammar: { type: Number, default: null },
    confidence: { type: Number, default: null },
    estimated: { type: Boolean, default: false },
    scoringVersion: { type: String },
    transcriptPreview: { type: String }
  },
  { _id: false }
)

const failureSchema = new mongoose.Schema(
  {
    stage: { type: String, enum: Object.values(FAILURE_STAGE), required: true },
    code: { type: String, enum: Object.values(SCORING_FAILURE), required: true },
    message: { type: String },
    at: { type: Date, required: true }
  },
  { _id: false }
)

const attemptSchema = createBaseSchema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true },
  kind: { type: String, enum: Object.values(ATTEMPT_KIND), required: true },
  mockTestId: { type: mongoose.Schema.Types.ObjectId, ref: 'MockTest', default: null },
  forecastId: { type: mongoose.Schema.Types.ObjectId, ref: 'Forecast', default: null },
  questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
  order: { type: Number, required: true },
  part: { type: Number, enum: [1, 2, 3], required: true },
  audioFileId: { type: mongoose.Schema.Types.ObjectId, ref: 'File', required: true },
  duration: { type: Number },
  question: { type: questionSnapshotSchema, required: true },
  status: { type: String, enum: Object.values(ATTEMPT_STATUS), default: ATTEMPT_STATUS.PENDING },
  summary: { type: summarySchema, default: null },
  failure: { type: failureSchema, default: null },
  refundedAt: { type: Date, default: null },
  reconcileTries: { type: Number, default: 0 },
  isPublic: { type: Boolean, default: false },
  idempotencyKey: { type: String, maxlength: IDEMPOTENCY_KEY_MAX }
})

attemptSchema.index({ userId: 1, questionId: 1, mockTestId: 1, createdAt: -1 })
attemptSchema.index({ questionId: 1, status: 1, isPublic: 1, 'summary.overall': -1 })
attemptSchema.index(
  { mockTestId: 1, order: 1 },
  { unique: true, partialFilterExpression: { mockTestId: { $type: 'objectId' } } }
)
attemptSchema.index(
  { mockTestId: 1, questionId: 1 },
  { unique: true, partialFilterExpression: { mockTestId: { $type: 'objectId' } } }
)
attemptSchema.index({ userId: 1, status: 1, createdAt: -1 })
attemptSchema.index({ status: 1, updatedAt: 1 })
attemptSchema.index({ createdAt: 1, userId: 1, kind: 1, mockTestId: 1, part: 1, status: 1, 'summary.overall': 1 })
attemptSchema.index({ forecastId: 1, userId: 1, mockTestId: 1, part: 1, status: 1, 'summary.overall': 1 })
attemptSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
)

export type QuestionSnapshot = {
  content: string
  part: number
  topicId?: string | null
  topicName?: string | null
  category?: string | null
  bulletPoints: string[]
  parentId?: string | null
  parentContent?: string | null
}

export type AttemptSummary = {
  overall: number | null
  fluency: number | null
  pronunciation: number | null
  lexical: number | null
  grammar: number | null
  confidence: number | null
  estimated: boolean
  scoringVersion?: string
  transcriptPreview?: string
}

export type AttemptFailure = {
  stage: (typeof FAILURE_STAGE)[keyof typeof FAILURE_STAGE]
  code: (typeof SCORING_FAILURE)[keyof typeof SCORING_FAILURE]
  message?: string
  at: Date
}

export type AttemptType = {
  _id: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  kind: AttemptKind
  mockTestId?: mongoose.Types.ObjectId | null
  forecastId?: mongoose.Types.ObjectId | null
  questionId: mongoose.Types.ObjectId
  order: number
  part: number
  audioFileId: mongoose.Types.ObjectId
  duration?: number
  question: QuestionSnapshot
  status: AttemptStatus
  summary?: AttemptSummary | null
  failure?: AttemptFailure | null
  refundedAt?: Date | null
  reconcileTries: number
  isPublic: boolean
  idempotencyKey?: string
  createdAt: Date
  updatedAt: Date
}

export const Attempt = mongoose.models.Attempt || mongoose.model<AttemptType>('Attempt', attemptSchema)
