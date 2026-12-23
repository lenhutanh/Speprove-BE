import { Socket } from 'socket.io'
import { container } from 'tsyringe'
import { logger } from '~/core/logging/logger'
import {
  getVoiceRoomSocketRoom,
  VOICE_ROOM_CHAT_CONFIG,
  VOICE_ROOM_SOCKET_EVENTS,
  VOICE_ROOM_SOCKET_ROOMS
} from './voice-room.constants'
import { VoiceRoomService } from './voice-room.service'

export function registerVoiceRoomSocket(socket: Socket, userId: string) {
  socket.on(VOICE_ROOM_SOCKET_EVENTS.LOBBY_JOIN, () => {
    socket.join(VOICE_ROOM_SOCKET_ROOMS.LOBBY)
  })

  socket.on(VOICE_ROOM_SOCKET_EVENTS.LOBBY_LEAVE, () => {
    socket.leave(VOICE_ROOM_SOCKET_ROOMS.LOBBY)
  })

  socket.on(VOICE_ROOM_SOCKET_EVENTS.ROOM_JOIN, async (roomId: string) => {
    try {
      if (await container.resolve(VoiceRoomService).canListen(roomId, userId)) {
        socket.join(getVoiceRoomSocketRoom(roomId))
      }
    } catch (error) {
      logger.warn('Cannot let a socket into a voice room:', error)
    }
  })

  socket.on(VOICE_ROOM_SOCKET_EVENTS.ROOM_LEAVE, (roomId: string) => {
    if (roomId) {
      socket.leave(getVoiceRoomSocketRoom(roomId))
    }
  })

  socket.on(
    VOICE_ROOM_SOCKET_EVENTS.CHAT_SEND,
    (data: {
      roomId: string
      message?: {
        id?: string
        text?: string
        senderName?: string
        senderAvatar?: string | null
      }
    }) => {
      const text = data?.message?.text?.trim()
      if (!data?.roomId || !text || text.length > VOICE_ROOM_CHAT_CONFIG.MAX_MESSAGE_LENGTH) return

      const roomKey = getVoiceRoomSocketRoom(data.roomId)
      if (!socket.rooms.has(roomKey)) return

      const payload = {
        id: data.message?.id || `${Date.now()}`,
        senderId: userId,
        senderName: data.message?.senderName || 'User',
        senderAvatar: data.message?.senderAvatar || null,
        text,
        timestamp: Date.now()
      }

      socket.to(roomKey).emit(VOICE_ROOM_SOCKET_EVENTS.CHAT_MESSAGE, payload)
    }
  )
}
