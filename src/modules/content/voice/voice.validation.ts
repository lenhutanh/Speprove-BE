import { z } from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { GENDER_KIND, VOICES } from './voice.constants'
import { defineList } from '~/core/persistence/list'

export const createVoiceSchema = createBodySchema({
  name: z
    .string()
    .min(1)
    .transform((str) => str.trim()),
  gender: z.nativeEnum(GENDER_KIND),
  voiceCode: z.enum(VOICES),
  speed: z.number().min(0.5).max(2).optional(),
  pitch: z.number().min(-20).max(20).optional()
})

export const updateVoiceSchema = createVoiceSchema.partial()

export const VOICE_LIST = defineList({ pagination: 'none', cap: 100, defaultSort: { field: 'name', order: 'asc' } })
