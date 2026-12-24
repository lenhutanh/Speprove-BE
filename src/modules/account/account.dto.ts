import { Compared } from '~/core/utils/period.util'
import { AccountStatusType, InterestType, OccupationType } from './account.constants'
import { GroupResponseDto } from './group/group.dto'

export type AccountSummaryDto = {
  id: string
  email: string
  fullName: string
}

/** What a learner tells the other people of a voice room. */
export type IntroductionDto = {
  bio: string | null
  occupation: OccupationType | null
  interests: InterestType[]
}

export type AccountResponseDto = IntroductionDto & {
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
  phone: string | null
  targetBand: number | null
  examDate: string | null
  onboardedAt: string | null
}

export type StudyGoalDto = {
  targetBand: number | null
  examDate: string | null
  balance: number
}

export type AccountStatsDto = { created: Compared }
