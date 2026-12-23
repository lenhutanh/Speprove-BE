import mongoose from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { FAILURE_STAGE, SCORING_FAILURE } from '../../assessment/public'
import { QuestionSnapshot, questionSnapshotSchema } from '../attempt/attempt.model'
import {
  LEVEL_TEST_TYPE,
  LevelTestKind,
  MAX_QUESTIONS_PER_MOCK_TEST,
  MOCK_TEST_NOTE_MAX,
  MOCK_TEST_STATUS,
  MOCK_TEST_TYPE,
  MockTestKind,
  MockTestStatus
} from './mock-test.constants'

const itemSchema = new mongoose.Schema(
  {
    order: { type: Number, required: true },
    part: { type: Number, enum: [1, 2, 3], required: true },
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question', required: true },
    question: { type: questionSnapshotSchema, required: true },
    note: { type: String, maxlength: MOCK_TEST_NOTE_MAX, default: '' }
  },
  { _id: false }
)

const resultSchema = new mongoose.Schema(
  {
    overall: { type: Number, default: null },
    average: { type: Number, default: null },
    fluency: { type: Number, default: null },
    pronunciation: { type: Number, default: null },
    lexical: { type: Number, default: null },
    grammar: { type: Number, default: null },
    confidence: { type: Number, default: null },
    estimated: { type: Boolean, default: false },
    byPart: {
      type: [
        new mongoose.Schema(
          {
            part: { type: Number, enum: [1, 2, 3], required: true },
            overall: { type: Number, default: null },
            fluency: { type: Number, default: null },
            pronunciation: { type: Number, default: null },
            lexical: { type: Number, default: null },
            grammar: { type: Number, default: null }
          },
          { _id: false }
        )
      ],
      default: []
    }
  },
  { _id: false }
)

const failureSchema = new mongoose.Schema(
  {
    attemptId: { type: mongoose.Schema.Types.ObjectId, ref: 'Attempt', required: true },
    stage: { type: String, enum: Object.values(FAILURE_STAGE), required: true },
    code: { type: String, enum: Object.values(SCORING_FAILURE), required: true }
  },
  { _id: false }
)

const mockTestSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
  forecastId: { type: mongoose.Schema.Types.ObjectId, ref: 'Forecast', required: true },
  type: {
    type: String,
    enum: [...Object.values(MOCK_TEST_TYPE), ...Object.values(LEVEL_TEST_TYPE)],
    required: true
  },
  voiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Voice', required: true },
  items: {
    type: [itemSchema],
    required: true,
    validate: (value: unknown[]) => value.length > 0 && value.length <= MAX_QUESTIONS_PER_MOCK_TEST
  },
  status: { type: String, enum: Object.values(MOCK_TEST_STATUS), default: MOCK_TEST_STATUS.NOT_STARTED },
  currentQuestionIndex: { type: Number, default: 0 },
  result: { type: resultSchema, default: null },
  failures: { type: [failureSchema], default: [] },
  startedAt: { type: Date, default: Date.now },
  finishedAt: { type: Date, default: null },
  scoringQueuedAt: { type: Date, default: null },
  refundedAt: { type: Date, default: null }
})

mockTestSchema.index({ userId: 1, status: 1, createdAt: -1 })
mockTestSchema.index({ status: 1, updatedAt: 1 })
mockTestSchema.index({ forecastId: 1, deletedAt: 1 })

export type MockTestItem = {
  order: number
  part: number
  questionId: mongoose.Types.ObjectId
  question: QuestionSnapshot
  note?: string
}

export type MockTestResult = {
  overall: number | null
  average: number | null
  fluency: number | null
  pronunciation: number | null
  lexical: number | null
  grammar: number | null
  confidence: number | null
  estimated: boolean
  byPart: {
    part: number
    overall: number | null
    fluency: number | null
    pronunciation: number | null
    lexical: number | null
    grammar: number | null
  }[]
}

export type MockTestType = {
  _id: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  forecastId: mongoose.Types.ObjectId
  type: MockTestKind | LevelTestKind
  voiceId: mongoose.Types.ObjectId
  items: MockTestItem[]
  status: MockTestStatus
  currentQuestionIndex: number
  result?: MockTestResult | null
  failures: { attemptId: mongoose.Types.ObjectId; stage: string; code: string }[]
  startedAt: Date
  finishedAt?: Date | null
  scoringQueuedAt?: Date | null
  refundedAt?: Date | null
  createdAt: Date
  updatedAt: Date
}

export const MockTest = mongoose.models.MockTest || mongoose.model<MockTestType>('MockTest', mockTestSchema)
