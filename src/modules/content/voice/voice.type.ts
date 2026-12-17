import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { createVoiceSchema, updateVoiceSchema, VOICE_ADMIN_LIST } from './voice.validation'

export type CreateVoiceBodyType = z.infer<typeof createVoiceSchema>['body']
export type UpdateVoiceBodyType = z.infer<typeof updateVoiceSchema>['body']
export type VoiceListQueryType = ListQuery<typeof VOICE_ADMIN_LIST>
