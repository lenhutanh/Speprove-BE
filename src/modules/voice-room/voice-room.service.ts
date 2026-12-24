import { Entity } from '~/core/persistence/entity.util'
import { inject, singleton } from 'tsyringe'
import { AppError } from '~/core/errors/app.error'
import { ERROR_CODES } from '~/core/errors/error.constants'
import { AccountService, type IntroductionDto } from '~/modules/account/public'
import { PUBLIC_FILE_URL_SELECT } from '~/modules/file/public'
import { SocketService } from '~/core/realtime/socket.service'
import { LiveKitProvider } from '~/modules/voice-room/adapters/livekit.provider'
import { IVoiceRoomRepository } from './voice-room.repository.interface'
import type { VoiceRoomType } from './voice-room.model'
import { hasJoined, isHostOf, isRemovedFrom, matchesInvite, mayEnter, newInviteCode } from './voice-room.access'
import { VOICE_ROOM_LIST } from './voice-room.validation'
import { Page } from '~/core/persistence/list'
import { VoiceRoomMapper } from './voice-room.mapper'
import {
  CreateVoiceRoomBody,
  GetActiveVoiceRoomsQuery,
  InviteCodeDto,
  JoinVoiceRoomBody,
  PinnedQuestionDto,
  UpdateVoiceRoomBody,
  VoiceRoomMemberDto,
  VoiceRoomResponseDto
} from './voice-room.type'
import { WebhookEvent } from 'livekit-server-sdk'
import {
  getVoiceRoomSocketRoom,
  LIVEKIT_WEBHOOK_EVENTS,
  SYSTEM_CHAT_SENDER,
  VOICE_ROOM_POLICY,
  VOICE_ROOM_SOCKET_EVENTS,
  VOICE_ROOM_SOCKET_ROOMS,
  VOICE_ROOM_STATUS
} from './voice-room.constants'
import { QuestionService } from '~/modules/content/public'
import { logger } from '~/core/logging/logger'
import { VOICE_ROOM_TOKENS } from '~/modules/voice-room/voice-room.constants'

@singleton()
export class VoiceRoomService {
  constructor(
    @inject(VOICE_ROOM_TOKENS.IVoiceRoomRepository)
    private readonly voiceRoomRepository: IVoiceRoomRepository,
    private readonly voiceRoomMapper: VoiceRoomMapper,
    private readonly liveKitProvider: LiveKitProvider,
    private readonly accountService: AccountService,
    private readonly socketService: SocketService,
    private readonly questionService: QuestionService
  ) {}

  public async createRoom(hostId: string, body: CreateVoiceRoomBody) {
    const existingActiveRoom = await this.voiceRoomRepository.findOne({
      hostId: hostId,
      status: VOICE_ROOM_STATUS.ACTIVE
    })

    if (existingActiveRoom) {
      throw new AppError(
        ERROR_CODES.BAD_REQUEST,
        'You already have an active voice room. Please close it before creating a new one.'
      )
    }

    const room = await this.voiceRoomRepository.create({
      title: body.title,
      topicType: body.topicType,
      level: body.level,
      maxParticipants: body.maxParticipants || 2,
      isPrivate: body.isPrivate || false,
      inviteCode: body.isPrivate ? newInviteCode() : null,
      welcomeMessage: body.welcomeMessage || null,
      hostId: hostId,
      status: VOICE_ROOM_STATUS.ACTIVE
    })

    const roomId = room.id

    await this.liveKitProvider.createRoom(roomId, room.maxParticipants, 600)

    const hostUser = await this.accountService.getMe(hostId)
    const hostDto = {
      id: hostId,
      name: hostUser.fullName,
      avatar: hostUser.avatarUrl || null
    }

    const roomDto = this.voiceRoomMapper.toResponse(room, 0, [], true, hostDto)

    if (!room.isPrivate) {
      this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_CREATED, { id: roomId })
    }

    return {
      room: roomDto
    }
  }

  /** Private rooms are only listed for their host. */
  public async getActiveRooms(query: GetActiveVoiceRoomsQuery, userId?: string): Promise<Page<VoiceRoomResponseDto>> {
    const { data: rooms, meta } = await this.voiceRoomRepository.list(
      VOICE_ROOM_LIST,
      query,
      { status: VOICE_ROOM_STATUS.ACTIVE, $or: [{ isPrivate: false }, ...(userId ? [{ hostId: userId }] : [])] },
      { path: 'hostId', select: 'fullName avatarId', populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT } }
    )

    if (rooms.length === 0) {
      return { data: [], meta }
    }

    const roomIds = rooms.map((r) => r.id)
    const lkRooms = await this.liveKitProvider.listRooms(roomIds)

    if (!lkRooms) {
      return { data: rooms.map((room) => this.voiceRoomMapper.toResponse(room, 0, [], false)), meta }
    }

    const lkRoomMap = new Map(lkRooms.map((r) => [r.name, r]))
    const validRooms: VoiceRoomResponseDto[] = []
    const zombieRoomIds: string[] = []
    const safeThresholdTime = Date.now() - 3 * 60 * 1000

    for (const room of rooms) {
      const roomId = room.id
      const lkRoom = lkRoomMap.get(roomId)

      if (!lkRoom) {
        const createdAtTime = new Date((room as any).createdAt).getTime()
        if (createdAtTime < safeThresholdTime) {
          zombieRoomIds.push(roomId)
        } else {
          validRooms.push(this.voiceRoomMapper.toResponse(room, 0, [], false))
        }
        continue
      }

      validRooms.push(this.voiceRoomMapper.toResponse(room, lkRoom.numParticipants, [], false))
    }

    if (zombieRoomIds.length > 0) {
      this.voiceRoomRepository
        .updateMany({ _id: { $in: zombieRoomIds as any } }, { status: VOICE_ROOM_STATUS.CLOSED, endedAt: new Date() })
        .catch((err) => {
          logger.warn('Failed to batch clean zombie rooms:', err?.message || err)
        })
    }

    return { data: validRooms, meta }
  }

  public async getRoomById(id: string, userId?: string): Promise<VoiceRoomResponseDto> {
    const room = await this.voiceRoomRepository.findById(id, {
      populate: [
        {
          path: 'hostId',
          select: 'fullName avatarId',
          populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
        },
        {
          path: 'pinnedQuestionId',
          populate: [
            { path: 'topicId', select: 'name' },
            { path: 'parentId', select: 'content' }
          ]
        }
      ]
    })
    if (!room || room.status !== VOICE_ROOM_STATUS.ACTIVE || !mayEnter(room, userId)) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found or has ended')
    }

    const participants = await this.liveKitProvider.listParticipants(id)
    const members: VoiceRoomMemberDto[] = participants.map((p) => {
      let avatar: string | null = null
      try {
        const parsed = JSON.parse(p.metadata || '{}')
        avatar = parsed.avatar || null
      } catch {
        avatar = null
      }
      return {
        id: p.identity,
        name: p.name,
        avatar
      }
    })

    const isHost = isHostOf(room, userId)

    return this.voiceRoomMapper.toResponse(room, members.length, members, isHost)
  }

  public async joinRoom(roomId: string, userId: string, body: JoinVoiceRoomBody) {
    const room = await this.voiceRoomRepository.findById(roomId, {
      populate: {
        path: 'hostId',
        select: 'fullName avatarId',
        populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
      }
    })
    if (!room || room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found or has ended')
    }

    if (isRemovedFrom(room, userId)) {
      throw new AppError(ERROR_CODES.VOICE_ROOM_REMOVED)
    }

    if (!mayEnter(room, userId) && !matchesInvite(room, body.inviteCode)) {
      throw new AppError(ERROR_CODES.VOICE_ROOM_INVITE_INVALID)
    }

    const isHost = isHostOf(room, userId)

    const participants = await this.liveKitProvider.listParticipants(roomId)
    const isAlreadyInRoom = participants.some((p) => p.identity === userId)

    if (!isAlreadyInRoom && participants.length >= room.maxParticipants) {
      throw new AppError(ERROR_CODES.VOICE_ROOM_FULL)
    }

    await this.voiceRoomRepository.updateById(roomId, { $addToSet: { memberIds: userId } })

    const user = await this.accountService.getMe(userId)
    const name = user.fullName
    const avatar = user.avatarUrl || null

    const token = await this.liveKitProvider.generateToken({
      roomId,
      identity: userId,
      name,
      avatar,
      isHost
    })

    const currentCount = isAlreadyInRoom ? participants.length : participants.length + 1

    return {
      room: this.voiceRoomMapper.toResponse(room, currentCount, [], isHost),
      token,
      serverUrl: this.liveKitProvider.getServerUrl()
    }
  }

  public async leaveRoom(roomId: string, userId: string): Promise<void> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    await this.liveKitProvider.removeParticipant(roomId, userId)

    const remainingCount = await this.liveKitProvider.getParticipantCount(roomId)

    this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_UPDATED, {
      id: roomId,
      currentParticipants: remainingCount
    })

    this.socketService.toRoom(getVoiceRoomSocketRoom(roomId), VOICE_ROOM_SOCKET_EVENTS.MEMBER_LEFT, {
      userId
    })
  }

  public async closeRoom(roomId: string, userId: string): Promise<void> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    if (!isHostOf(room, userId)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can close this room')
    }

    await this.voiceRoomRepository.updateById(roomId, {
      status: VOICE_ROOM_STATUS.CLOSED,
      endedAt: new Date()
    })

    await this.liveKitProvider.deleteRoom(roomId)

    this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_CLOSED, { id: roomId })
    this.socketService.toRoom(getVoiceRoomSocketRoom(roomId), VOICE_ROOM_SOCKET_EVENTS.ROOM_CLOSED, { id: roomId })
  }

  public async renewInviteCode(roomId: string, userId: string): Promise<InviteCodeDto> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room || room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found or has ended')
    }

    if (!isHostOf(room, userId)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can change the invite link')
    }

    if (!room.isPrivate) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'A public room has no invite code')
    }

    const inviteCode = newInviteCode()
    await this.voiceRoomRepository.updateById(roomId, { inviteCode })
    return { inviteCode }
  }

  /** Whether a socket of this person may receive the chat and the events of the room. */
  public async canListen(roomId: string, userId: string): Promise<boolean> {
    const room = await this.voiceRoomRepository.findById(roomId)
    return room?.status === VOICE_ROOM_STATUS.ACTIVE && mayEnter(room, userId)
  }

  /** Only people of the same room read what a person says about themselves. */
  public async getIntroduction(roomId: string, readerId: string, userId: string): Promise<IntroductionDto> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room || !hasJoined(room, readerId) || !hasJoined(room, userId)) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'This person is not in your room')
    }
    return await this.accountService.getIntroduction(userId)
  }

  public async updateRoom(roomId: string, userId: string, body: UpdateVoiceRoomBody): Promise<VoiceRoomResponseDto> {
    const room = await this.voiceRoomRepository.findById(roomId, {
      populate: {
        path: 'hostId',
        select: 'fullName avatarId',
        populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
      }
    })
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    if (!isHostOf(room, userId)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can update this room')
    }

    const currentCount = await this.liveKitProvider.getParticipantCount(roomId)

    if (body.maxParticipants !== undefined && body.maxParticipants < currentCount) {
      throw new AppError(
        ERROR_CODES.BAD_REQUEST,
        `Cannot set maximum participants (${body.maxParticipants}) lower than current participant count (${currentCount})`
      )
    }

    const updateData: any = {}
    if (body.title !== undefined) updateData.title = body.title
    if (body.topicType !== undefined) updateData.topicType = body.topicType
    if (body.level !== undefined) updateData.level = body.level
    if (body.maxParticipants !== undefined) updateData.maxParticipants = body.maxParticipants
    if (body.isPrivate !== undefined) {
      updateData.isPrivate = body.isPrivate
      updateData.inviteCode = body.isPrivate ? (room.inviteCode ?? newInviteCode()) : null
    }
    if (body.speakingPolicy !== undefined) {
      updateData.speakingPolicy = body.speakingPolicy
    }
    if (body.questionPinPolicy !== undefined) {
      updateData.questionPinPolicy = body.questionPinPolicy
    }
    if (body.welcomeMessage !== undefined) {
      updateData.welcomeMessage = body.welcomeMessage
    }

    const updatedRoom = await this.voiceRoomRepository.updateById(roomId, updateData, {
      populate: [
        {
          path: 'hostId',
          select: 'fullName avatarId',
          populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
        },
        {
          path: 'pinnedQuestionId',
          populate: [
            { path: 'topicId', select: 'name' },
            { path: 'parentId', select: 'content' }
          ]
        }
      ]
    })
    if (!updatedRoom) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Failed to update voice room')
    }

    this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_UPDATED, { id: roomId })
    this.socketService.toRoom(
      getVoiceRoomSocketRoom(roomId),
      VOICE_ROOM_SOCKET_EVENTS.DETAILS_UPDATED,
      this.voiceRoomMapper.toResponse(updatedRoom, currentCount)
    )

    return this.voiceRoomMapper.toResponse(updatedRoom, currentCount, [], true)
  }

  public async pinQuestion(roomId: string, userId: string, questionId: string): Promise<PinnedQuestionDto> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    const isHost = isHostOf(room, userId)
    const canPin = isHost || room.questionPinPolicy === VOICE_ROOM_POLICY.ALL
    if (!canPin) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can pin questions in this room')
    }

    const question = await this.questionService.getSummary(questionId)
    const pinnedQuestionDto: PinnedQuestionDto = {
      questionId: question.id,
      content: question.content,
      part: question.part,
      category: question.category,
      topicName: question.topicName,
      bulletPoints: question.bulletPoints,
      parentContent: question.parentContent,
      pinnedBy: userId,
      pinnedAt: new Date()
    }

    await this.voiceRoomRepository.updateById(roomId, {
      pinnedQuestionId: question.id
    })

    this.socketService.toRoom(
      getVoiceRoomSocketRoom(roomId),
      VOICE_ROOM_SOCKET_EVENTS.QUESTION_PINNED,
      pinnedQuestionDto
    )

    return pinnedQuestionDto
  }

  public async unpinQuestion(roomId: string, userId: string): Promise<void> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    const isHost = isHostOf(room, userId)
    const canPin = isHost || room.questionPinPolicy === VOICE_ROOM_POLICY.ALL
    if (!canPin) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can unpin questions in this room')
    }

    await this.voiceRoomRepository.updateById(roomId, {
      pinnedQuestionId: null
    })

    this.socketService.toRoom(getVoiceRoomSocketRoom(roomId), VOICE_ROOM_SOCKET_EVENTS.QUESTION_UNPINNED, { roomId })
  }

  public async handleWebhookEvent(event: WebhookEvent): Promise<void> {
    const roomName = event?.room?.name
    if (!roomName) return

    switch (event.event) {
      case LIVEKIT_WEBHOOK_EVENTS.PARTICIPANT_JOINED:
        await this.handleParticipantJoined(roomName, event)
        break
      case LIVEKIT_WEBHOOK_EVENTS.PARTICIPANT_LEFT:
        this.handleParticipantLeft(roomName, event)
        break
      case LIVEKIT_WEBHOOK_EVENTS.ROOM_FINISHED:
        await this.handleRoomFinished(roomName)
        break
    }
  }

  private async handleParticipantJoined(roomId: string, event: WebhookEvent): Promise<void> {
    const room = await this.voiceRoomRepository.findById(roomId)
    // A token given before the removal still opens the room at LiveKit
    if (room && event.participant && isRemovedFrom(room, event.participant.identity)) {
      await this.liveKitProvider.removeParticipant(roomId, event.participant.identity)
      return
    }

    this.broadcastLobbyParticipantCount(roomId, event.room?.numParticipants || 0)

    if (!event.participant) return

    const avatar = this.parseParticipantAvatar(event.participant.metadata)
    const roomKey = getVoiceRoomSocketRoom(roomId)

    this.socketService.toRoom(roomKey, VOICE_ROOM_SOCKET_EVENTS.MEMBER_JOINED, {
      id: event.participant.identity,
      name: event.participant.name,
      avatar
    })

    if (event.participant.name && room?.welcomeMessage) {
      this.sendWelcomeMessage(roomId, room.welcomeMessage, event.participant.name)
    }
  }

  private handleParticipantLeft(roomId: string, event: WebhookEvent): void {
    this.broadcastLobbyParticipantCount(roomId, event.room?.numParticipants || 0)

    if (event.participant?.identity) {
      const roomKey = getVoiceRoomSocketRoom(roomId)
      this.socketService.toRoom(roomKey, VOICE_ROOM_SOCKET_EVENTS.MEMBER_LEFT, {
        userId: event.participant.identity
      })
    }
  }

  private async handleRoomFinished(roomId: string): Promise<void> {
    await this.voiceRoomRepository.updateById(roomId, {
      status: VOICE_ROOM_STATUS.CLOSED,
      endedAt: new Date()
    })
    this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_CLOSED, { id: roomId })
  }

  private sendWelcomeMessage(roomId: string, welcomeMessage: string, participantName: string): void {
    const processedMessage = welcomeMessage.replace(/\[username\]/gi, participantName)
    const roomKey = getVoiceRoomSocketRoom(roomId)

    this.socketService.toRoom(roomKey, VOICE_ROOM_SOCKET_EVENTS.CHAT_MESSAGE, {
      id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
      senderId: SYSTEM_CHAT_SENDER.ID,
      senderName: SYSTEM_CHAT_SENDER.NAME,
      senderAvatar: null,
      text: processedMessage,
      timestamp: Date.now()
    })
  }

  private broadcastLobbyParticipantCount(roomId: string, currentParticipants: number): void {
    this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_UPDATED, {
      id: roomId,
      currentParticipants
    })
  }

  private parseParticipantAvatar(metadata?: string): string | null {
    if (!metadata) return null
    try {
      const parsed = JSON.parse(metadata)
      return parsed.avatar || null
    } catch {
      return null
    }
  }

  public async transferHost(
    roomId: string,
    currentHostId: string,
    targetUserId: string
  ): Promise<VoiceRoomResponseDto> {
    const room = await this.voiceRoomRepository.findById(roomId, {
      populate: {
        path: 'hostId',
        select: 'fullName avatarId',
        populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
      }
    })
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    if (!isHostOf(room, currentHostId)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the current host can transfer host permissions')
    }

    if (currentHostId === targetUserId) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'You are already the host of this room')
    }

    const participants = await this.liveKitProvider.listParticipants(roomId)
    const isTargetInRoom = participants.some((p) => p.identity === targetUserId)
    if (!isTargetInRoom) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Target user is not currently in this voice room')
    }

    const updatedRoom = await this.voiceRoomRepository.updateById(
      roomId,
      { hostId: targetUserId },
      {
        populate: [
          {
            path: 'hostId',
            select: 'fullName avatarId',
            populate: { path: 'avatarId', select: PUBLIC_FILE_URL_SELECT }
          },
          {
            path: 'pinnedQuestionId',
            populate: [
              { path: 'topicId', select: 'name' },
              { path: 'parentId', select: 'content' }
            ]
          }
        ]
      }
    )

    if (!updatedRoom) {
      throw new AppError(ERROR_CODES.INTERNAL_SERVER_ERROR, 'Failed to transfer host')
    }

    const responseDtoForRoom = this.voiceRoomMapper.toResponse(updatedRoom, participants.length)

    this.socketService.toRoom(VOICE_ROOM_SOCKET_ROOMS.LOBBY, VOICE_ROOM_SOCKET_EVENTS.ROOM_UPDATED, { id: roomId })
    this.socketService.toRoom(
      getVoiceRoomSocketRoom(roomId),
      VOICE_ROOM_SOCKET_EVENTS.HOST_TRANSFERRED,
      responseDtoForRoom
    )

    return responseDtoForRoom
  }

  public async muteParticipant(roomId: string, currentHostId: string, targetUserId: string): Promise<void> {
    return this.setParticipantSpeakingPermission(roomId, currentHostId, targetUserId, false)
  }

  public async unmuteParticipant(roomId: string, currentHostId: string, targetUserId: string): Promise<void> {
    return this.setParticipantSpeakingPermission(roomId, currentHostId, targetUserId, true)
  }

  private async setParticipantSpeakingPermission(
    roomId: string,
    currentHostId: string,
    targetUserId: string,
    canPublish: boolean
  ): Promise<void> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    if (!isHostOf(room, currentHostId)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can modify speaking permissions')
    }

    if (currentHostId === targetUserId) {
      throw new AppError(
        ERROR_CODES.BAD_REQUEST,
        'Host cannot modify their own speaking permission through this action'
      )
    }

    await this.liveKitProvider.setParticipantSpeakingPermission(roomId, targetUserId, canPublish)

    this.socketService.toRoom(getVoiceRoomSocketRoom(roomId), VOICE_ROOM_SOCKET_EVENTS.MEMBER_MUTED, {
      targetUserId,
      canPublish
    })
  }

  public async kickParticipant(roomId: string, currentHostId: string, targetUserId: string): Promise<void> {
    const room = await this.voiceRoomRepository.findById(roomId)
    if (!room) {
      throw new AppError(ERROR_CODES.NOT_FOUND, 'Voice room not found')
    }

    if (room.status !== VOICE_ROOM_STATUS.ACTIVE) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Voice room has already ended')
    }

    if (!isHostOf(room, currentHostId)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, 'Only the host can kick participants')
    }

    if (currentHostId === targetUserId) {
      throw new AppError(ERROR_CODES.BAD_REQUEST, 'Host cannot kick themselves')
    }

    await this.voiceRoomRepository.updateById(roomId, {
      $addToSet: { removedUserIds: targetUserId },
      $pull: { memberIds: targetUserId }
    })
    await this.liveKitProvider.removeParticipant(roomId, targetUserId)

    const roomKey = getVoiceRoomSocketRoom(roomId)
    this.socketService.toRoom(roomKey, VOICE_ROOM_SOCKET_EVENTS.MEMBER_KICKED, { targetUserId })
    this.socketService.leaveRoom(targetUserId, roomKey)
  }
}
