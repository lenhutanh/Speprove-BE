import { z } from 'zod'
import { createVoiceSchema, updateVoiceSchema } from './voice.validation'

export type CreateVoiceBodyType = z.infer<typeof createVoiceSchema>['body']
export type UpdateVoiceBodyType = z.infer<typeof updateVoiceSchema>['body']
