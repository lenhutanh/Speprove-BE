import z from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { createSpeakingSessionSchema, SPEAKING_SESSION_LIST } from './speaking-session.validation'

export type CreateSpeakingSessionBodyType = z.infer<typeof createSpeakingSessionSchema>['body']

export type SpeakingSessionQueryType = ListQuery<typeof SPEAKING_SESSION_LIST>
