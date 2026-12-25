import mongoose from 'mongoose'
import { createBaseSchema } from '~/core/persistence/base.schema'
import { PART_KIND } from '~/modules/content/public'
import { CRITERIA } from '~/modules/practice/public'
import { SESSION_KIND } from './learning-path.constants'
import type { StageState } from './learning-path.type'

const { ObjectId } = mongoose.Schema.Types

export const embedded = (definition: mongoose.SchemaDefinition) =>
  new mongoose.Schema(definition, { _id: false, id: false })

const criterion = { type: String, enum: [...CRITERIA, null], default: null }
const orNull = { type: Number, default: null }

export const focusSchema = embedded({
  part: { type: Number, enum: [...Object.values(PART_KIND), null], default: null },
  criterion
})

/** What the running stage of a path and a finished one have in common. */
export const stageFields: mongoose.SchemaDefinition = {
  number: { type: Number, required: true },
  plan: { type: [{ type: String, enum: Object.values(SESSION_KIND) }], required: true },
  themes: {
    type: [embedded({ id: { type: ObjectId, ref: 'Theme', required: true }, name: { type: String, required: true } })],
    default: []
  },
  focus: { type: focusSchema, required: true },
  startedAt: { type: Date, required: true }
}

const reportSchema = embedded({
  parts: {
    type: [
      embedded({
        part: { type: Number, enum: Object.values(PART_KIND), required: true },
        practice: orNull,
        test: orNull
      })
    ],
    required: true
  },
  grown: criterion,
  weak: criterion,
  next: { type: focusSchema, required: true },
  points: { type: Number, required: true }
})

const learningStageSchema = createBaseSchema({
  userId: { type: ObjectId, ref: 'Account', required: true },
  ...stageFields,
  endedAt: { type: Date, required: true },
  testId: { type: ObjectId, ref: 'MockTest', default: null },
  report: { type: reportSchema, default: null }
})

learningStageSchema.index({ userId: 1, number: 1 }, { unique: true })
learningStageSchema.index({ userId: 1, testId: 1 })

export type LearningStageType = StageState & {
  _id: mongoose.Types.ObjectId
  userId: mongoose.Types.ObjectId
}

export const LearningStage =
  mongoose.models.LearningStage || mongoose.model<LearningStageType>('LearningStage', learningStageSchema)
