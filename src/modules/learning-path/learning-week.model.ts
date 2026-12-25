import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { CRITERIA, MOCK_TEST_TYPE } from '~/modules/practice/public'
import { DAYS_PER_WEEK, SESSION_KIND, TASK_TYPE, WEEK_KIND } from './learning-path.constants'
import type { WeekState } from './learning-path.type'
import { embedded, focusSchema } from './learning-stage.model'

const { ObjectId } = mongoose.Schema.Types
const PARTS = [1, 2, 3]

const resultSchema = embedded(
  Object.fromEntries(['overall', ...CRITERIA].map((key) => [key, { type: Number, default: null }]))
)

const taskSchema = embedded({
  id: { type: ObjectId, required: true },
  type: { type: String, enum: Object.values(TASK_TYPE), required: true },
  part: { type: Number, enum: PARTS, required: true },
  unitId: { type: ObjectId, default: null },
  questionId: { type: ObjectId, ref: 'Question', default: null },
  forecastQuestionId: { type: ObjectId, ref: 'ForecastQuestion', default: null },
  forecastSlug: { type: String, default: null },
  content: { type: String, default: null },
  wordCount: { type: Number, default: 0 },
  mockType: { type: String, enum: [...Object.values(MOCK_TEST_TYPE), null], default: null },
  attemptId: { type: ObjectId, ref: 'Attempt', default: null },
  mockTestId: { type: ObjectId, ref: 'MockTest', default: null },
  before: {
    type: embedded({ attemptId: { type: ObjectId, ref: 'Attempt', required: true }, result: resultSchema }),
    default: null
  },
  result: { type: resultSchema, default: null },
  doneAt: { type: Date, default: null }
})

const sessionSchema = embedded({
  id: { type: ObjectId, required: true },
  kind: { type: String, enum: Object.values(SESSION_KIND), required: true },
  stepId: { type: ObjectId, default: null },
  number: { type: Number, default: null },
  order: { type: Number, required: true },
  date: { type: String, required: true },
  minutes: { type: Number, required: true },
  builtAt: { type: Date, default: null },
  doneAt: { type: Date, default: null },
  tasks: { type: [taskSchema], default: [] }
})

const learningWeekSchema = createBaseSchema({
  userId: { type: ObjectId, ref: 'Account', required: true },
  kind: { type: String, enum: Object.values(WEEK_KIND), required: true },
  startDate: { type: String, required: true },
  band: { type: Number, default: null },
  focus: { type: focusSchema, default: null },
  sessions: {
    type: [sessionSchema],
    required: true,
    validate: (sessions: unknown[]) => sessions.length <= DAYS_PER_WEEK
  }
})

learningWeekSchema.index({ userId: 1, startDate: -1, kind: 1 }, { unique: true })

export type LearningWeekType = WeekState & {
  _id: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
}

export const LearningWeek =
  mongoose.models.LearningWeek || mongoose.model<LearningWeekType>('LearningWeek', learningWeekSchema)
