import { z } from 'zod'
import { createBodySchema, queryParamsSchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { objectIdSchema } from '~/core/utils/validators.util'
import { examDateSchema, targetBandSchema } from '~/modules/account/public'
import { LEVEL_TEST_TYPE } from '~/modules/practice/public'
import { BAND, DAYS_PER_WEEK, PACE, REMINDER_HOUR, STUDY_DAYS } from './learning-path.constants'

const speakingBandSchema = z.number().min(BAND.MIN).max(BAND.MAX).multipleOf(BAND.STEP)

const studyDaysSchema = z
  .array(z.number().int().min(1).max(DAYS_PER_WEEK))
  .min(STUDY_DAYS.MIN)
  .max(STUDY_DAYS.MAX)
  .refine((days) => new Set(days).size === days.length, 'A study day can be chosen once')
  .transform((days) => [...days].sort((a, b) => a - b))

export const saveGoalSchema = createBodySchema({
  targetBand: targetBandSchema,
  examDate: examDateSchema.nullable(),
  studyDays: studyDaysSchema,
  pace: z.nativeEnum(PACE),
  speakingBand: speakingBandSchema.optional()
})

export const saveReminderSchema = createBodySchema({
  isOn: z.boolean(),
  hour: z.number().int().min(REMINDER_HOUR.MIN).max(REMINDER_HOUR.MAX)
})

/** `acceptedPoints` is the price that the learner saw. */
const startTestBody = z.object({
  kind: z.nativeEnum(LEVEL_TEST_TYPE).optional(),
  acceptedPoints: z.number().int().min(0).default(0)
})

// The first version sent no body
export const startTestSchema = z.object({
  body: z.preprocess((body) => body ?? {}, startTestBody)
})

export const reportParamsSchema = z.object({ params: z.object({ testId: objectIdSchema }) })

export const LEARNING_WEEK_LIST = defineList({
  pagination: 'offset',
  defaultSort: { field: 'startDate', order: 'desc' }
})

/** The list has one order: the lowest score first. */
export const REVIEW_LIST = defineList({
  pagination: 'offset',
  defaultSort: { field: 'band', order: 'asc' }
})

export const reviewQuerySchema = REVIEW_LIST.requestSchema

export const weekQuerySchema = LEARNING_WEEK_LIST.requestSchema

export const paceOptionsSchema = queryParamsSchema({
  from: z.coerce.number().pipe(speakingBandSchema).optional(),
  target: z.coerce.number().pipe(targetBandSchema).optional(),
  examDate: examDateSchema.optional()
})
