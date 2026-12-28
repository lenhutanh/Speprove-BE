import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { ACCOUNT_LIMITS } from '~/modules/account/public'
import { CRITERIA, LEVEL_TEST_TYPE } from '~/modules/practice/public'
import {
  BAND,
  BREAK_REMINDERS_MAX,
  LEVEL_SOURCE,
  NEWS_TYPE,
  PACE,
  PATH_PHASE,
  REMINDER_HOUR,
  STUDY_DAYS,
  TEST_OUTCOME
} from './learning-path.constants'
import type { PathState } from './learning-path.type'
import { embedded, stageFields } from './learning-stage.model'

const { ObjectId } = mongoose.Schema.Types
const bandNumber = { type: Number, min: BAND.MIN, max: BAND.MAX }

const levelSchema = embedded({
  overall: { ...bandNumber, required: true },
  average: { ...bandNumber, default: null },
  ...Object.fromEntries(CRITERIA.map((criterion) => [criterion, { ...bandNumber, default: null }])),
  source: { type: String, enum: Object.values(LEVEL_SOURCE), required: true },
  at: { type: Date, required: true }
})

const milestoneSchema = embedded({
  band: { ...bandNumber, required: true },
  weeks: { type: Number, required: true },
  passedAt: { type: Date, default: null }
})

const currentSchema = embedded({
  band: { ...bandNumber, required: true },
  isMaintenance: { type: Boolean, required: true },
  startedAt: { type: String, required: true },
  triedInStep: { type: Number, default: null },
  minutesDone: { type: Number, required: true },
  sessionsDone: { type: Number, required: true }
})

const stepSchema = embedded({
  id: { type: ObjectId, required: true },
  ...stageFields,
  sessionsPlanned: { type: Number, required: true },
  sessionsDone: { type: Number, required: true },
  scoresFrom: { type: Date, required: true },
  missed: { type: Number, default: 0 },
  sessionsRewarded: { type: Boolean, default: false },
  testRewardId: { type: ObjectId, required: true },
  miniTestId: { type: ObjectId, ref: 'MockTest', default: null },
  testDoneBy: { type: ObjectId, ref: 'MockTest', default: null }
})

const lastTestSchema = embedded({
  id: { type: ObjectId, required: true },
  kind: { type: String, enum: Object.values(LEVEL_TEST_TYPE), required: true },
  outcome: { type: String, enum: Object.values(TEST_OUTCOME), required: true },
  at: { type: Date, required: true }
})

const newsSchema = embedded({
  key: { type: String, required: true },
  type: { type: String, enum: Object.values(NEWS_TYPE), required: true },
  points: { type: Number, required: true },
  at: { type: Date, required: true },
  passed: {
    type: embedded({
      from: { type: Number, required: true },
      to: { type: Number, required: true },
      weeks: { type: Number, required: true },
      sessions: { type: Number, required: true },
      criterion: { type: String, enum: [...CRITERIA, null], default: null }
    }),
    default: null
  }
})

const reminderSchema = embedded({
  isOn: { type: Boolean, required: true },
  hour: { type: Number, min: REMINDER_HOUR.MIN, max: REMINDER_HOUR.MAX, required: true },
  breakReminders: { type: Number, min: 0, max: BREAK_REMINDERS_MAX, default: 0 },
  testToldInStep: { type: Number, default: null }
})

const learningPathSchema = createBaseSchema({
  userId: { type: ObjectId, ref: 'Account', required: true },
  revision: { type: Number, default: 0 },
  studyDays: {
    type: [{ type: Number, min: 1, max: STUDY_DAYS.MAX }],
    required: true,
    validate: (days: number[]) => days.length >= STUDY_DAYS.MIN && days.length <= STUDY_DAYS.MAX
  },
  pace: { type: String, enum: Object.values(PACE), required: true },
  phase: { type: String, enum: Object.values(PATH_PHASE), required: true },
  builtFor: {
    type: embedded({
      targetBand: {
        type: Number,
        min: ACCOUNT_LIMITS.TARGET_BAND_MIN,
        max: ACCOUNT_LIMITS.TARGET_BAND_MAX,
        required: true
      },
      examDate: { type: String, default: null }
    }),
    required: true
  },
  level: { type: levelSchema, default: null },
  startDate: { type: String, required: true },
  milestones: { type: [milestoneSchema], default: [] },
  current: { type: currentSchema, default: null },
  step: { type: stepSchema, default: null },
  measuredBand: { ...bandNumber, default: null },
  learnedThemeIds: { type: [{ type: ObjectId, ref: 'Theme' }], default: [] },
  themeRound: { type: Number, default: 1 },
  paidTryLeft: { type: Boolean, default: false },
  lastTestStep: { type: Number, default: null },
  activeTestId: { type: ObjectId, ref: 'MockTest', default: null },
  activeTestPaid: { type: Boolean, default: false },
  lastTest: { type: lastTestSchema, default: null },
  placementDone: { type: Boolean, default: false },
  silentTests: { type: Number, default: 0 },
  rewardedBands: { type: [Number], default: [] },
  news: { type: [newsSchema], default: [] },
  reminder: { type: reminderSchema }
})

learningPathSchema.index({ userId: 1 }, { unique: true })
learningPathSchema.index({ 'reminder.isOn': 1, 'reminder.hour': 1 })

export type LearningPathType = PathState & {
  _id: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
  revision: number
}

export const LearningPath =
  mongoose.models.LearningPath || mongoose.model<LearningPathType>('LearningPath', learningPathSchema)
