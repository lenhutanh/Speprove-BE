import mongoose from 'mongoose'
import { createBaseSchema, SOFT_DELETE_FIELDS } from '~/core/persistence/base.schema'
import { SESSION_STATUS, SPEAKING_SESSION_TYPE } from './speaking-session.constants'
import { bandScoresSchema } from '../attempt/attempt.model'

const sessionPart1TopicSchema = new mongoose.Schema(
  {
    forecastTopicId: { type: mongoose.Schema.Types.ObjectId, ref: 'ForecastTopic' },
    forecastQuestionIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ForecastQuestion' }]
  },
  { _id: false }
)

const sessionQuestionSchema = new mongoose.Schema(
  {
    part1: { type: [sessionPart1TopicSchema] },
    part2: { type: mongoose.Schema.Types.ObjectId, ref: 'ForecastQuestion' },
    part3: [{ type: mongoose.Schema.Types.ObjectId, ref: 'ForecastQuestion' }]
  },
  { _id: false }
)

const speakingSessionSchema = createBaseSchema({
  ...SOFT_DELETE_FIELDS,
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'Account', required: true, index: true },
  forecastId: { type: mongoose.Schema.Types.ObjectId, ref: 'Forecast', required: true },
  type: {
    type: String,
    enum: Object.values(SPEAKING_SESSION_TYPE),
    required: true
  },
  voiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Voice', required: true },
  questions: { type: sessionQuestionSchema, required: true },
  status: { type: Number, enum: Object.values(SESSION_STATUS), default: SESSION_STATUS.NOT_STARTED },
  currentQuestionIndex: { type: Number, default: 0 },
  result: { type: bandScoresSchema, default: null },
  startedAt: { type: Date, default: Date.now },
  finishedAt: { type: Date, default: null },
  retryCount: { type: Number, default: 0 },
  refundedAt: { type: Date, default: null },
  scoringQueuedAt: { type: Date, default: null }
})

export type SpeakingSessionType = mongoose.InferSchemaType<typeof speakingSessionSchema> & {
  _id: mongoose.Types.ObjectId
}
export const SpeakingSession =
  mongoose.models.SpeakingSession || mongoose.model<SpeakingSessionType>('SpeakingSession', speakingSessionSchema)
