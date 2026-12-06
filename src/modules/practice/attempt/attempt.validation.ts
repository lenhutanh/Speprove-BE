import z from 'zod'
import {
  createBodySchema,
  idParamSchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { SPEAKING_SESSION_MODE } from '../mock-test/speaking-session.constants'
import { objectIdSchema } from '~/core/utils/validators.util'
import { defineList } from '~/core/persistence/list'

export const createAttemptSchema = createBodySchema({
  speakingSessionId: objectIdSchema.optional(),
  forecastQuestionId: objectIdSchema,
  audioFileId: objectIdSchema,
  mode: z.nativeEnum(SPEAKING_SESSION_MODE)
}).refine(
  (data) => {
    if (data.body.mode === SPEAKING_SESSION_MODE.MOCK && !data.body.speakingSessionId) {
      return false
    }
    return true
  },
  {
    message: 'speakingSessionId is required when mode is MOCK',
    path: ['speakingSessionId']
  }
)

export const ATTEMPT_LIST = defineList({
  pagination: 'offset',
  filters: { forecastQuestionId: objectIdSchema.optional(), speakingSessionId: objectIdSchema.optional() },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const attemptQuerySchema = ATTEMPT_LIST.requestSchema

export const getLeaderboardSchema = queryParamsSchema({
  forecastQuestionId: objectIdSchema,
  band: z.coerce.number().int().min(6).max(8)
})

export const shareAttemptSchema = updateBodySchema({
  isPublic: z.boolean()
})

export const getWordAudioSchema = queryParamsSchema({
  wordIndex: z.coerce.number().int().min(0),
  voiceId: objectIdSchema
}).merge(idParamSchema)
