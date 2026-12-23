import { Compared } from '~/core/utils/period.util'
import { AccountStatusType } from './account.constants'
import { GroupResponseDto } from './group/group.dto'

export type AccountSummaryDto = {
  id: string
  email: string
  fullName: string
}

export type AccountResponseDto = {
  id: string
  email: string
  fullName: string
  avatarUrl: string
  status: AccountStatusType
  group: GroupResponseDto | null
  isSuperAdmin: boolean
  createdAt: string
  selectedVoiceId?: string
  balance: number
  hasPassword: boolean
}

export type AccountStatsDto = { created: Compared }
