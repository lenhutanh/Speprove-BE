import z from 'zod'
import {
  createBodySchema,
  idParamSchema,
  listQuerySchema,
  queryParamsSchema,
  updateBodySchema
} from '~/core/persistence/base.validation'
import { SPEAKING_SESSION_MODE } from '../mock-test/speaking-session.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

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

export const attemptQuerySchema = listQuerySchema({
  forecastQuestionId: objectIdSchema.optional(),
  speakingSessionId: objectIdSchema.optional()
})

export const getLeaderboardSchema = listQuerySchema({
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
