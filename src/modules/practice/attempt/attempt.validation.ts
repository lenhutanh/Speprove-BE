import z from 'zod'
import {
  createBodySchema,
  idParamSchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { objectIdSchema } from '~/core/utils/validators.util'
import { defineList } from '~/core/persistence/list'
import { PART_KIND } from '../../content/public'
import { IDEMPOTENCY_KEY_MAX } from './attempt.constants'

export const createAttemptSchema = createBodySchema({
  questionId: objectIdSchema,
  audioFileId: objectIdSchema,
  mockTestId: objectIdSchema.optional(),
  forecastId: objectIdSchema.optional()
})

export const idempotencyKeySchema = z.string().trim().min(1).max(IDEMPOTENCY_KEY_MAX)

export const ATTEMPT_LIST = defineList({
  pagination: 'offset',
  filters: { questionId: objectIdSchema.optional() },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const attemptQuerySchema = ATTEMPT_LIST.requestSchema

export const getLeaderboardSchema = queryParamsSchema({
  questionId: objectIdSchema,
  band: z.coerce.number().int().min(6).max(8)
})

export const shareAttemptSchema = updateBodySchema({
  isPublic: z.boolean()
})

export const getWordAudioSchema = queryParamsSchema({
  wordIndex: z.coerce.number().int().min(0),
  voiceId: objectIdSchema
}).merge(idParamSchema)

export const practiceSummarySchema = queryParamsSchema({ forecastId: objectIdSchema })

export const contentStatsSchema = queryParamsSchema({
  forecastId: objectIdSchema.optional(),
  part: z.coerce.number().pipe(z.literal(Object.values(PART_KIND)))
})
