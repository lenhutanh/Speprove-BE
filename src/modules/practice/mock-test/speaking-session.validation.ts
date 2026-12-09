import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { defineList } from '~/core/persistence/list'
import { SPEAKING_SESSION_TYPE } from './speaking-session.constants'
import { objectIdSchema } from '~/core/utils/validators.util'

export const createSpeakingSessionSchema = createBodySchema({
  voiceId: objectIdSchema.optional(),
  type: z.nativeEnum(SPEAKING_SESSION_TYPE)
})

export const SPEAKING_SESSION_LIST = defineList({
  pagination: 'offset',
  filters: { forecastId: objectIdSchema.optional() },
  defaultSort: { field: 'createdAt', order: 'desc' }
})

export const speakingSessionQuerySchema = SPEAKING_SESSION_LIST.requestSchema
