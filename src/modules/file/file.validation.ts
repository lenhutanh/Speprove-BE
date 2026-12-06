import z from 'zod'
import { createBodySchema } from '~/core/persistence/base.validation'
import { AUDIO_PURPOSE, IMAGE_PURPOSE } from './file.constants'

export const uploadImageSchema = createBodySchema({
  purpose: z.enum(Object.values(IMAGE_PURPOSE))
})

export const uploadAudioSchema = createBodySchema({
  purpose: z.enum(Object.values(AUDIO_PURPOSE))
})
