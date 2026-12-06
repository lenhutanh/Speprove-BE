import { Entity, isEntity } from '~/core/persistence/entity.util'
import { singleton } from 'tsyringe'
import { BaseMapper } from '~/core/persistence/base.mapper'
import type { VoiceRoomType } from './voice-room.model'
import { VoiceRoomHostDto, VoiceRoomMemberDto, VoiceRoomResponseDto } from './voice-room.type'

@singleton()
export class VoiceRoomMapper extends BaseMapper<Entity<VoiceRoomType>, VoiceRoomResponseDto> {
  toResponse(
    entity: Entity<VoiceRoomType>,
    currentParticipants: number = 0,
    members: VoiceRoomMemberDto[] = [],
    includePinCode: boolean = false,
    customHost?: VoiceRoomHostDto
  ): VoiceRoomResponseDto {
    const hostDoc = entity.hostId as any
    const hostAvatar =
      customHost?.avatar ||
      (hostDoc?.avatarId && typeof hostDoc.avatarId === 'object' && 'url' in hostDoc.avatarId
        ? hostDoc.avatarId.url
        : hostDoc?.avatarUrl || null)

    const host: VoiceRoomHostDto = customHost || {
      id: isEntity(hostDoc) ? hostDoc.id : entity.hostId?.toString() || '',
      name: hostDoc?.fullName || hostDoc?.username || 'Host',
      avatar: hostAvatar
    }

    const pinnedDoc = (entity as any).pinnedQuestionId
    let pinnedQuestion = null
    if (isEntity(pinnedDoc)) {
      pinnedQuestion = {
        questionId: pinnedDoc.id,
        content: pinnedDoc.content,
        part: pinnedDoc.part,
        category: pinnedDoc.category || null,
        topicName: pinnedDoc.topicId?.name || null,
        bulletPoints: pinnedDoc.bulletPoints || [],
        parentContent: pinnedDoc.parentId?.content || null
      }
    }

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
      createdAt: (entity as any).createdAt || new Date()
    }

    if (includePinCode && entity.pinCode) {
      response.pinCode = entity.pinCode
    }

    return response
  }
}
