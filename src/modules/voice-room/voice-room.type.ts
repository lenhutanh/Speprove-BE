import { ListQuery } from '~/core/persistence/list'
import { VoiceRoomLevelType, VoiceRoomPolicyType, VoiceRoomTopicType } from './voice-room.constants'
import { VOICE_ROOM_LIST } from './voice-room.validation'

export interface CreateVoiceRoomBody {
  title: string
  topicType?: VoiceRoomTopicType
  level?: VoiceRoomLevelType
  maxParticipants?: number
  isPrivate?: boolean
  welcomeMessage?: string | null
}

export interface UpdateVoiceRoomBody {
  title?: string
  topicType?: VoiceRoomTopicType
  level?: VoiceRoomLevelType
  maxParticipants?: number
  isPrivate?: boolean
  speakingPolicy?: VoiceRoomPolicyType
  questionPinPolicy?: VoiceRoomPolicyType
  welcomeMessage?: string | null
}

export interface PinQuestionBody {
  questionId: string
}

export interface PinnedQuestionDto {
  questionId: string
  content: string
  part: number
  category?: string | null
  topicName?: string | null
  bulletPoints?: string[]
  parentContent?: string | null
  pinnedBy?: string | null
  pinnedAt?: Date | string | null
}

export interface JoinVoiceRoomBody {
  inviteCode?: string
}

export interface InviteCodeDto {
  inviteCode: string
}

export type GetActiveVoiceRoomsQuery = ListQuery<typeof VOICE_ROOM_LIST>

export interface VoiceRoomHostDto {
  id: string
  name: string
  avatar: string | null
}

export interface VoiceRoomMemberDto {
  id: string
  name: string
  avatar?: string | null
}

export interface VoiceRoomResponseDto {
  id: string
  title: string
  topicType: VoiceRoomTopicType
  level: VoiceRoomLevelType
  maxParticipants: number
  isPrivate: boolean
  /** Only for the host of a private room */
  inviteCode?: string
  host: VoiceRoomHostDto
  status: string
  currentParticipants: number
  members: VoiceRoomMemberDto[]
  speakingPolicy: VoiceRoomPolicyType
  questionPinPolicy: VoiceRoomPolicyType
  welcomeMessage: string | null
  pinnedQuestion?: PinnedQuestionDto | null
  createdAt: Date
}
