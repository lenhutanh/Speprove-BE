import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import { ACCOUNT_LIST, updateSelectedVoiceSchema } from './account.validation'

export type AccountListQuery = ListQuery<typeof ACCOUNT_LIST>

export type UpdateSelectedVoiceBodyType = z.infer<typeof updateSelectedVoiceSchema>['body']
