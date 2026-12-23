import { asPopulated, Entity } from '~/core/persistence/entity.util'
import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import { buildPublicFileUrl } from '~/modules/file/public'
import type { VoiceRoomType } from './voice-room.model'
import { VoiceRoomHostDto, VoiceRoomMemberDto, VoiceRoomResponseDto } from './voice-room.type'

@singleton()
export class VoiceRoomMapper extends BaseMapper<Entity<VoiceRoomType>, VoiceRoomResponseDto> {
  toResponse(
    entity: Entity<VoiceRoomType>,
    currentParticipants: number = 0,
    members: VoiceRoomMemberDto[] = [],
    includeInviteCode: boolean = false,
    customHost?: VoiceRoomHostDto
  ): VoiceRoomResponseDto {
    const hostDoc = asPopulated<{
      id: string
      fullName?: string
      avatarId?: unknown
      avatarUrl?: string
    }>(entity.hostId)
    const hostAvatarFile = asPopulated<{ storageKey: string }>(hostDoc?.avatarId)
    const hostAvatarUrl = hostAvatarFile ? buildPublicFileUrl(hostAvatarFile.storageKey) : null
    const hostAvatar = customHost?.avatar || hostAvatarUrl || hostDoc?.avatarUrl || null

    const host: VoiceRoomHostDto = customHost || {
      id: hostDoc ? hostDoc.id : entity.hostId,
      name: hostDoc?.fullName || 'Host',
      avatar: hostAvatar
    }

    const pinnedDoc = asPopulated<{
      id: string
      content: string
      part: number
      category?: string
      topicId?: { name?: string }
      bulletPoints?: string[]
      parentId?: { content?: string }
    }>(entity.pinnedQuestionId)
    const pinnedQuestion = pinnedDoc
      ? {
          questionId: pinnedDoc.id,
          content: pinnedDoc.content,
          part: pinnedDoc.part,
          category: pinnedDoc.category || null,
          topicName: pinnedDoc.topicId?.name || null,
          bulletPoints: pinnedDoc.bulletPoints || [],
          parentContent: pinnedDoc.parentId?.content || null
        }
      : null

    const response: VoiceRoomResponseDto = {
      id: entity.id,
      title: entity.title,
      topicType: entity.topicType,
      level: entity.level,
      maxParticipants: entity.maxParticipants,
      isPrivate: entity.isPrivate,
      host,
      status: entity.status,
      currentParticipants,
      members,
      speakingPolicy: entity.speakingPolicy,
      questionPinPolicy: entity.questionPinPolicy,
      welcomeMessage: entity.welcomeMessage ?? null,
      pinnedQuestion,
      createdAt: entity.createdAt || new Date()
    }

    if (includeInviteCode && entity.inviteCode) {
      response.inviteCode = entity.inviteCode
    }

    return response
  }
}
