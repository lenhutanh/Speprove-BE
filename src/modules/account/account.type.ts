import { z } from 'zod'
import { ListQuery } from '~/core/persistence/list'
import {
  ACCOUNT_LIST,
  updateAccountGroupSchema,
  updateAccountStatusSchema,
  updateProfileSchema,
  updateSelectedVoiceSchema
} from './account.validation'

export type AccountListQuery = ListQuery<typeof ACCOUNT_LIST>

export type UpdateProfileBodyType = z.infer<typeof updateProfileSchema>['body']

export type UpdateSelectedVoiceBodyType = z.infer<typeof updateSelectedVoiceSchema>['body']

export type UpdateAccountStatusBodyType = z.infer<typeof updateAccountStatusSchema>['body']

export type UpdateAccountGroupBodyType = z.infer<typeof updateAccountGroupSchema>['body']

export type CreateAccountInput = {
  email: string
  fullName: string
  password?: string | null
}
